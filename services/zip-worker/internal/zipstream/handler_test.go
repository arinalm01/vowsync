package zipstream_test

import (
	"archive/zip"
	"bytes"
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"vowsync/zip-worker/internal/auth"
	"vowsync/zip-worker/internal/db"
	"vowsync/zip-worker/internal/zipstream"
)

type stubRepo struct{ clips []db.ClipObject }

func (s *stubRepo) GetProjectClipsForDownload(_ context.Context, _ string, _ string) (*db.ProjectDownloadMeta, error) {
	return &db.ProjectDownloadMeta{Slug: "andi-sinta", Expired: false, Clips: s.clips}, nil
}

type stubObjectFetcher struct{ files map[string][]byte }

func (f *stubObjectFetcher) OpenObject(_ context.Context, key string) (io.ReadCloser, error) {
	return io.NopCloser(bytes.NewReader(f.files[key])), nil
}

func TestStreamZipHandler_RejectsInvalidAndMismatchedJWT(t *testing.T) {
	secret := "test-zip-secret-32-chars-minimum"
	h := zipstream.NewHandler(secret, &stubRepo{}, &stubObjectFetcher{})

	reqBad := httptest.NewRequest(http.MethodGet, "/stream-zip?projectId=proj-1&token=bad", nil)
	recBad := httptest.NewRecorder()
	h.ServeHTTP(recBad, reqBad)
	if recBad.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", recBad.Code)
	}

	tokenStr, _ := jwt.NewWithClaims(jwt.SigningMethodHS256, auth.DownloadClaims{
		ProjectID: "proj-1",
		Scope:     "raw",
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   "andi-sinta",
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(5 * time.Minute)),
		},
	}).SignedString([]byte(secret))

	reqMismatch := httptest.NewRequest(http.MethodGet, "/stream-zip?projectId=proj-2&token="+tokenStr, nil)
	recMismatch := httptest.NewRecorder()
	h.ServeHTTP(recMismatch, reqMismatch)
	if recMismatch.Code != http.StatusForbidden {
		t.Fatalf("expected 403, got %d", recMismatch.Code)
	}
}

func TestStreamZipHandler_StreamsValidZipWithStoreAndDeduplicatedNames(t *testing.T) {
	secret := "test-zip-secret-32-chars-minimum"
	tokenStr, err := jwt.NewWithClaims(jwt.SigningMethodHS256, auth.DownloadClaims{
		ProjectID: "proj-1",
		Scope:     "raw",
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   "andi-sinta",
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(5 * time.Minute)),
		},
	}).SignedString([]byte(secret))
	if err != nil {
		t.Fatal(err)
	}

	h := zipstream.NewHandler(
		secret,
		&stubRepo{clips: []db.ClipObject{
			{FileName: "clip.mp4", ObjectKey: "k1"},
			{FileName: "clip.mp4", ObjectKey: "k2"},
		}},
		&stubObjectFetcher{files: map[string][]byte{
			"k1": []byte("VIDEO_ONE_BYTES"),
			"k2": []byte("VIDEO_TWO_BYTES"),
		}},
	)

	req := httptest.NewRequest(http.MethodGet, "/stream-zip?projectId=proj-1&token="+tokenStr+"&scope=raw", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}

	zr, err := zip.NewReader(bytes.NewReader(rec.Body.Bytes()), int64(rec.Body.Len()))
	if err != nil {
		t.Fatalf("invalid zip: %v", err)
	}
	if len(zr.File) != 2 {
		t.Fatalf("expected 2 files, got %d", len(zr.File))
	}
	if zr.File[0].Name != "clip.mp4" || zr.File[1].Name != "clip (2).mp4" {
		t.Fatalf("unexpected names: %s, %s", zr.File[0].Name, zr.File[1].Name)
	}
	if zr.File[0].Method != zip.Store {
		t.Fatalf("expected zip.Store, got %d", zr.File[0].Method)
	}

	rc, _ := zr.File[0].Open()
	b, _ := io.ReadAll(rc)
	_ = rc.Close()
	if string(b) != "VIDEO_ONE_BYTES" {
		t.Fatalf("unexpected file 0 content: %q", string(b))
	}
}
