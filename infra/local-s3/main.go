package main

import (
	"crypto/md5"
	"crypto/rand"
	"encoding/hex"
	"encoding/xml"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
)

type initiateResult struct {
	XMLName  xml.Name `xml:"InitiateMultipartUploadResult"`
	Bucket   string   `xml:"Bucket"`
	Key      string   `xml:"Key"`
	UploadID string   `xml:"UploadId"`
}

type completeResult struct {
	XMLName  xml.Name `xml:"CompleteMultipartUploadResult"`
	Location string   `xml:"Location"`
	Bucket   string   `xml:"Bucket"`
	Key      string   `xml:"Key"`
	ETag     string   `xml:"ETag"`
}

type completeUploadReq struct {
	Parts []struct {
		PartNumber int    `xml:"PartNumber"`
		ETag       string `xml:"ETag"`
	} `xml:"Part"`
}

func randomID() string {
	b := make([]byte, 12)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func parseBucketAndKey(urlPath string) (string, string, bool) {
	trimmed := strings.TrimPrefix(urlPath, "/")
	idx := strings.IndexByte(trimmed, '/')
	if idx <= 0 {
		return trimmed, "", false
	}
	bucket := trimmed[:idx]
	key := filepath.ToSlash(filepath.Clean("/" + trimmed[idx+1:]))
	key = strings.TrimPrefix(key, "/")
	return bucket, key, key != ""
}

func setCors(w http.ResponseWriter) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Methods", "GET, PUT, POST, DELETE, HEAD, OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "*")
	w.Header().Set("Access-Control-Expose-Headers", "ETag, Content-Length, Content-Range, Accept-Ranges")
}

func main() {
	rootDir := filepath.Join(".", ".local-s3-data")
	objectsDir := filepath.Join(rootDir, "objects")
	uploadsDir := filepath.Join(rootDir, "uploads")
	_ = os.MkdirAll(objectsDir, 0o755)
	_ = os.MkdirAll(uploadsDir, 0o755)

	mux := http.NewServeMux()
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		setCors(w)
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusOK)
			return
		}

		bucket, key, hasKey := parseBucketAndKey(r.URL.Path)
		if bucket == "" || !hasKey {
			http.Error(w, "Missing bucket/key", http.StatusBadRequest)
			return
		}

		q := r.URL.Query()
		objPath := filepath.Join(objectsDir, bucket, filepath.FromSlash(key))

		switch {
		case r.Method == http.MethodPost && q.Has("uploads"):
			uploadID := randomID()
			_ = os.MkdirAll(filepath.Join(uploadsDir, uploadID), 0o755)
			w.Header().Set("Content-Type", "application/xml")
			_ = xml.NewEncoder(w).Encode(initiateResult{
				Bucket:   bucket,
				Key:      key,
				UploadID: uploadID,
			})

		case r.Method == http.MethodPut && q.Has("uploadId") && q.Has("partNumber"):
			uploadID := q.Get("uploadId")
			partNum, err := strconv.Atoi(q.Get("partNumber"))
			if err != nil || partNum < 1 {
				http.Error(w, "Invalid partNumber", http.StatusBadRequest)
				return
			}
			partDir := filepath.Join(uploadsDir, uploadID)
			if _, err := os.Stat(partDir); err != nil {
				http.Error(w, "Upload not found", http.StatusNotFound)
				return
			}
			data, err := io.ReadAll(r.Body)
			if err != nil {
				http.Error(w, "Read body failed", http.StatusBadRequest)
				return
			}
			if err := os.WriteFile(filepath.Join(partDir, fmt.Sprintf("%06d", partNum)), data, 0o644); err != nil {
				http.Error(w, "Write part failed", http.StatusInternalServerError)
				return
			}
			sum := md5.Sum(data)
			etag := fmt.Sprintf(`"%s"`, hex.EncodeToString(sum[:]))
			w.Header().Set("ETag", etag)
			w.WriteHeader(http.StatusOK)

		case r.Method == http.MethodPost && q.Has("uploadId"):
			uploadID := q.Get("uploadId")
			partDir := filepath.Join(uploadsDir, uploadID)
			var reqBody completeUploadReq
			_ = xml.NewDecoder(r.Body).Decode(&reqBody)

			sort.Slice(reqBody.Parts, func(i, j int) bool {
				return reqBody.Parts[i].PartNumber < reqBody.Parts[j].PartNumber
			})

			_ = os.MkdirAll(filepath.Dir(objPath), 0o755)
			outFile, err := os.Create(objPath)
			if err != nil {
				http.Error(w, "Create object failed", http.StatusInternalServerError)
				return
			}
			h := md5.New()
			for _, p := range reqBody.Parts {
				pBytes, err := os.ReadFile(filepath.Join(partDir, fmt.Sprintf("%06d", p.PartNumber)))
				if err != nil {
					_ = outFile.Close()
					http.Error(w, "Missing uploaded part", http.StatusBadRequest)
					return
				}
				_, _ = outFile.Write(pBytes)
				_, _ = h.Write(pBytes)
			}
			_ = outFile.Close()
			_ = os.RemoveAll(partDir)

			etag := fmt.Sprintf(`"%s"`, hex.EncodeToString(h.Sum(nil)))
			w.Header().Set("Content-Type", "application/xml")
			_ = xml.NewEncoder(w).Encode(completeResult{
				Location: fmt.Sprintf("http://%s/%s/%s", r.Host, bucket, key),
				Bucket:   bucket,
				Key:      key,
				ETag:     etag,
			})

		case r.Method == http.MethodDelete && q.Has("uploadId"):
			_ = os.RemoveAll(filepath.Join(uploadsDir, q.Get("uploadId")))
			w.WriteHeader(http.StatusNoContent)

		case r.Method == http.MethodPut:
			_ = os.MkdirAll(filepath.Dir(objPath), 0o755)
			data, err := io.ReadAll(r.Body)
			if err != nil {
				http.Error(w, "Read failed", http.StatusBadRequest)
				return
			}
			_ = os.WriteFile(objPath, data, 0o644)
			sum := md5.Sum(data)
			w.Header().Set("ETag", fmt.Sprintf(`"%s"`, hex.EncodeToString(sum[:])))
			w.WriteHeader(http.StatusOK)

		case r.Method == http.MethodGet || r.Method == http.MethodHead:
			f, err := os.Open(objPath)
			if err != nil {
				http.Error(w, "Not found", http.StatusNotFound)
				return
			}
			defer f.Close()
			stat, err := f.Stat()
			if err != nil {
				http.Error(w, "Stat failed", http.StatusInternalServerError)
				return
			}
			if disp := q.Get("response-content-disposition"); disp != "" {
				w.Header().Set("Content-Disposition", disp)
			}
			w.Header().Set("Content-Type", "video/mp4")
			http.ServeContent(w, r, filepath.Base(key), stat.ModTime(), f)

		default:
			http.Error(w, "Unsupported operation", http.StatusMethodNotAllowed)
		}
	})

	addr := ":9000"
	log.Printf("vowsync local-s3 listening on %s", addr)
	log.Fatal(http.ListenAndServe(addr, mux))
}
