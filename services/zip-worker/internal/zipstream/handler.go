package zipstream

import (
	"archive/zip"
	"fmt"
	"io"
	"net/http"
	"path/filepath"
	"strings"
	"time"

	"vowsync/zip-worker/internal/auth"
	"vowsync/zip-worker/internal/db"
	"vowsync/zip-worker/internal/storage"
)

const copyBufSize = 32 * 1024

type Handler struct {
	jwtSecret string
	repo      db.Repository
	fetcher   storage.ObjectFetcher
}

func NewHandler(jwtSecret string, repo db.Repository, fetcher storage.ObjectFetcher) *Handler {
	return &Handler{
		jwtSecret: jwtSecret,
		repo:      repo,
		fetcher:   fetcher,
	}
}

func uniqueFileName(rawName string, used map[string]int) string {
	base := filepath.Base(strings.TrimSpace(rawName))
	if base == "" || base == "." || base == "/" {
		base = "clip.mp4"
	}
	count := used[base]
	used[base] = count + 1
	if count == 0 {
		return base
	}
	ext := filepath.Ext(base)
	stem := strings.TrimSuffix(base, ext)
	return fmt.Sprintf("%s (%d)%s", stem, count+1, ext)
}

func (h *Handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	q := r.URL.Query()
	projectID := strings.TrimSpace(q.Get("projectId"))
	tokenStr := strings.TrimSpace(q.Get("token"))
	scope := strings.TrimSpace(q.Get("scope"))
	if scope == "" {
		scope = "raw"
	}

	claims, err := auth.VerifyDownloadToken(tokenStr, h.jwtSecret)
	if err != nil {
		http.Error(w, "Unauthorized: "+err.Error(), http.StatusUnauthorized)
		return
	}
	if projectID == "" || claims.ProjectID != projectID {
		http.Error(w, "Forbidden: project mismatch", http.StatusForbidden)
		return
	}
	if scope != claims.Scope {
		scope = claims.Scope
	}

	meta, err := h.repo.GetProjectClipsForDownload(r.Context(), projectID, scope)
	if err != nil {
		http.Error(w, "Failed to query clips", http.StatusInternalServerError)
		return
	}
	if meta == nil {
		http.Error(w, "Project not found", http.StatusNotFound)
		return
	}
	if meta.Expired {
		http.Error(w, "Gallery expired", http.StatusGone)
		return
	}
	if len(meta.Clips) == 0 {
		http.Error(w, "No clips available for download", http.StatusNotFound)
		return
	}

	archiveName := fmt.Sprintf("%s-%s-clips.zip", meta.Slug, scope)
	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, archiveName))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(http.StatusOK)

	zw := zip.NewWriter(w)
	defer zw.Close()

	usedNames := make(map[string]int, len(meta.Clips))
	buf := make([]byte, copyBufSize)

	for _, clip := range meta.Clips {
		rc, err := h.fetcher.OpenObject(r.Context(), clip.ObjectKey)
		if err != nil {
			return
		}

		modTime := clip.RecordedAt
		if modTime.IsZero() {
			modTime = time.Now()
		}

		hdr := &zip.FileHeader{
			Name:     uniqueFileName(clip.FileName, usedNames),
			Method:   zip.Store,
			Modified: modTime,
		}
		entryWriter, err := zw.CreateHeader(hdr)
		if err != nil {
			_ = rc.Close()
			return
		}

		_, copyErr := io.CopyBuffer(entryWriter, rc, buf)
		_ = rc.Close()
		if copyErr != nil {
			return
		}
	}
}
