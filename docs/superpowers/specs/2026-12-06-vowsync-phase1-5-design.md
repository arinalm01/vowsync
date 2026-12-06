# VowSync (Phases 1–5) — Architecture & Design Specification

**Date:** 2026-12-06
**Scope:** Phases 1–5 from [project_blueprint_specification_antigravity.md](../../../project_blueprint_specification_antigravity.md) (Next.js Web App + PostgreSQL/Supabase + Dual-Mode S3/R2 & Cloudflare Stream + Go Streaming ZIP Worker). Flutter Mobile App is explicitly deferred to Phase 6 as a separate sub-project.

---

## 1. System Architecture & Monorepo Layout

VowSync uses a cleanly bounded monorepo separating the web application, the streaming ZIP microservice, database migrations, and local development infrastructure:

```text
vowsync/
├── apps/
│   └── web/                          # Next.js 15 (App Router, TypeScript, Tailwind CSS)
│       ├── src/
│       │   ├── app/
│       │   │   ├── (auth)/login/     # WCC login & registration
│       │   │   ├── dashboard/        # WCC Creator Dashboard (projects, rundowns, vendors, uploads, SLA)
│       │   │   ├── [slug]/           # Client Web Gallery (Cover, PIN/Guest gate, Dual-Tab, Vertical Player)
│       │   │   └── api/
│       │   │       ├── auth/         # WCC session login/register/logout
│       │   │       ├── projects/     # CRUD projects, rundowns, vendors, SLA status
│       │   │       ├── gallery/[slug]/ # Public metadata, verify-pin, clips, favorite toggle, single download
│       │   │       ├── uploads/multipart/{init,complete,abort}/
│       │   │       ├── media/[id]/   # Local media proxy / stream fallback
│       │   │       └── webhooks/cloudflare-stream/
│       │   ├── lib/
│       │   │   ├── config/env.ts     # Validated environment config (dual-mode switches)
│       │   │   ├── db/               # PostgreSQL pool (pg) + Supabase client adapter
│       │   │   ├── storage/          # StorageProvider interface (Cloudflare R2 & MinIO S3-compatible)
│       │   │   ├── stream/           # StreamProvider interface (Cloudflare Stream & Local fallback)
│       │   │   ├── auth/             # WCC session + Client PIN hashing + Download JWT (HS256)
│       │   │   └── domain/           # Rundown timestamp matcher, SLA calculator, caption generator
│       │   └── components/
│       │       ├── gallery/          # CoverScreen, PinModal, DualTabs, VerticalSwipePlayer, CaptionCard
│       │       └── dashboard/        # ProjectForm, RundownEditor, VendorEditor, MultipartDropzone, SlaCountdown
│       ├── tests/                    # Vitest unit & API integration tests + Playwright E2E
│       └── package.json
├── services/
│   └── zip-worker/                   # Go 1.23+ HTTP streaming ZIP microservice
│       ├── cmd/zipworker/main.go
│       ├── internal/
│       │   ├── auth/jwt.go           # HS256 JWT verification matching apps/web
│       │   ├── db/queries.go         # pgx query for authorized project clips
│       │   ├── storage/s3.go         # aws-sdk-go-v2 S3/R2 client (dual endpoint)
│       │   └── zipstream/handler.go  # Zero-temp-disk zip.Writer with zip.Store
│       ├── internal/zipstream/handler_test.go
│       └── go.mod
├── supabase/
│   └── migrations/
│       └── 0001_initial_schema.sql
├── infra/
│   └── docker-compose.yml            # PostgreSQL 16 + MinIO + bucket init
├── docs/
│   └── superpowers/specs/
└── .env.example
```

---

## 2. Dual-Mode Infrastructure & Adapter Boundaries

Every external dependency sits behind an explicit TypeScript interface in `apps/web/src/lib/` selected via environment configuration (`VOWSYNC_MODE=local|cloud` or granular flags):

| Capability | Local Dev Mode (`local`) | Cloud Production Mode (`cloud`) |
| :--- | :--- | :--- |
| **PostgreSQL** | Docker PostgreSQL 16 (`DATABASE_URL`) via `pg` | Supabase PostgreSQL (`DATABASE_URL` / Supabase Service Role) |
| **WCC Auth** | Email + `scrypt` password hash + signed `HttpOnly` JWT cookie | Supabase Auth (`supabase_auth_id`) + signed `HttpOnly` session |
| **Object Storage (Raw/Edited)** | MinIO S3-compatible (`MINIO_ENDPOINT`, forcePathStyle) | Cloudflare R2 (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`) |
| **Video Streaming (Playback)** | Presigned S3 GET URL proxied via `/api/media/[id]/stream` (MP4/HLS) | Cloudflare Stream `/copy` ingest using short-lived R2 Presigned GET URL -> HLS `.m3u8` |
| **ZIP Streaming** | Go `zip-worker` reading from MinIO endpoint | Go `zip-worker` reading from Cloudflare R2 endpoint |

---

## 3. Database Schema & Business Logic Rules

`supabase/migrations/0001_initial_schema.sql` implements all 5 tables from the blueprint with security and timezone fixes:

1. **`users`**
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `email VARCHAR(255) UNIQUE NOT NULL`
   - `password_hash TEXT` (used in `local` mode)
   - `supabase_auth_id UUID UNIQUE` (used in `cloud` mode)
   - `brand_name VARCHAR(255) NOT NULL`
   - `brand_logo_url TEXT`
   - `subscription_tier VARCHAR(50) NOT NULL DEFAULT 'pay_per_event'` (`'free' | 'pay_per_event' | 'pro'`)
   - `credits_remaining INT NOT NULL DEFAULT 2`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

2. **`projects`**
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE`
   - `couple_names VARCHAR(255) NOT NULL`
   - `event_date DATE NOT NULL`
   - `timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Jakarta'`
   - `slug VARCHAR(255) UNIQUE NOT NULL`
   - `client_pin_hash TEXT NOT NULL` (4–6 digit PIN hashed via `scrypt`, never returned in public API responses)
   - `guest_mode_enabled BOOLEAN NOT NULL DEFAULT TRUE`
   - `sla_deadline TIMESTAMPTZ NOT NULL` (default: `event_date 23:59:59` in `projects.timezone` + 24 hours)
   - `expires_at TIMESTAMPTZ NOT NULL` (default: `NOW() + INTERVAL '30 days'`)
   - `total_size_bytes BIGINT NOT NULL DEFAULT 0`
   - `status VARCHAR(50) NOT NULL DEFAULT 'active'` (`'draft' | 'uploading' | 'delivered' | 'expired'`)
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

3. **`rundowns`**
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE`
   - `title VARCHAR(100) NOT NULL`
   - `start_time TIME NOT NULL`
   - `end_time TIME NOT NULL`
   - `sort_order INT NOT NULL DEFAULT 0`

4. **`media_clips`**
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE`
   - `rundown_id UUID REFERENCES rundowns(id) ON DELETE SET NULL`
   - `clip_type VARCHAR(20) NOT NULL CHECK (clip_type IN ('raw', 'edited'))`
   - `file_name VARCHAR(255) NOT NULL`
   - `r2_object_key TEXT NOT NULL`
   - `stream_video_id VARCHAR(255)`
   - `hls_playback_url TEXT`
   - `thumbnail_url TEXT`
   - `duration_seconds DOUBLE PRECISION`
   - `file_size_bytes BIGINT NOT NULL`
   - `recorded_at TIMESTAMPTZ`
   - `is_favorited BOOLEAN NOT NULL DEFAULT FALSE`
   - `caption_text TEXT`
   - `upload_status VARCHAR(20) NOT NULL DEFAULT 'ready'` (`'uploading' | 'processing' | 'ready' | 'failed'`)
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

5. **`project_vendors`**
   - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE`
   - `role VARCHAR(100) NOT NULL`
   - `vendor_name VARCHAR(255) NOT NULL`
   - `instagram_handle VARCHAR(100)`
   - `tiktok_handle VARCHAR(100)`

### Confirmed Business Logic Rules
- **Credit Deduction:** Creating a project while `subscription_tier = 'pay_per_event'` atomically decrements `credits_remaining` by `1` inside the creation transaction; creation fails with HTTP `402` if `credits_remaining <= 0`. `'pro'` does not decrement; `'free'` is capped at 1 active non-expired project.
- **Rundown Auto-Matching:** Given `recordedAt` (`TIMESTAMPTZ`) and `project.timezone`, convert `recordedAt` to local `HH:MM:SS` in `project.timezone`. A rundown matches if:
  - Normal window (`start_time <= end_time`): `start_time <= localTime <= end_time`.
  - Cross-midnight window (`end_time < start_time`): `localTime >= start_time OR localTime <= end_time`.
  - If multiple overlap, lowest `sort_order` wins; if none match, `rundown_id = NULL` (grouped under "Uncategorized / BTS").
- **Guest Mode vs PIN-Verified Access:**
  - `GET /api/gallery/[slug]` returns project branding, `guest_mode_enabled`, `expires_at`, and `hasPinSession` without exposing `client_pin_hash`.
  - If `guest_mode_enabled = true` and user selects Guest Mode, playback URLs for Ready-to-Post & Raw Moments are accessible for watching only; **Favorite Toggle**, **Single Clip Download**, **Download Original**, and **Download All Raw Clips (ZIP)** return HTTP `403` and show a PIN unlock prompt in UI.
  - `POST /api/gallery/[slug]/verify-pin` verifies the 4–6 digit PIN against `client_pin_hash`, sets an `HttpOnly` signed gallery session cookie, and enables all download & favorite actions plus short-lived download JWT issuance.
- **Auto-Expiry Enforcement:** Any project where `NOW() > expires_at` or `status = 'expired'` renders an expired gallery notice and blocks media/ZIP downloads (`410 Gone`).
- **Reserved Slugs:** Project creation/update rejects reserved top-level route slugs (`login`, `register`, `dashboard`, `api`, `health`, `_next`) with HTTP `400` to prevent App Router route shadowing.

---

## 4. Core Data Flows & Error Handling

### 4.1 Multipart Upload (5 MB Chunks)
1. Dashboard (or future Flutter client) calls `POST /api/uploads/multipart/init` with `{ projectId, fileName, contentType, fileSize, clipType, recordedAt?, captionText?, rundownId? }`.
2. Server verifies WCC ownership, resolves `rundown_id` (explicit `rundownId` overrides auto-match by `recordedAt`), creates `r2_object_key = "projects/{projectId}/{clipType}/{uuid}-{safeFileName}"`, initiates S3 `CreateMultipartUpload`, computes part count `ceil(fileSize / 5MB)` (minimum 1), and returns `{ uploadId, objectKey, partSizeBytes: 5242880, parts: [{ partNumber, presignedUrl }] }`.
3. Client uploads chunks directly to R2/MinIO via `PUT presignedUrl` with up to 3 retries per part, collecting `{ PartNumber, ETag }`.
4. Client calls `POST /api/uploads/multipart/complete` with `{ projectId, uploadId, objectKey, parts, metadata }`.
5. Server executes `CompleteMultipartUpload`, inserts into `media_clips` and updates `projects.total_size_bytes` in a DB transaction, then triggers `StreamProvider.ingestFromStorage(objectKey)`:
   - In `cloud` mode: generates 1-hour Presigned GET URL from R2 and calls Cloudflare Stream `/copy`, storing `stream_video_id` (`upload_status = 'processing'`).
   - In `local` mode: sets `hls_playback_url = "/api/media/{clipId}/stream"` (`upload_status = 'ready'`).
6. On failure before completion, client calls `POST /api/uploads/multipart/abort` to clean up S3 multipart state.

### 4.2 Cloudflare Stream Webhook
- `POST /api/webhooks/cloudflare-stream` verifies `Webhook-Signature` HMAC-SHA256 (`time=...,sig1=...`) against `CLOUDFLARE_STREAM_WEBHOOK_SECRET`, parses `uid`, `readyToStream`, `playback.hls`, `thumbnail`, `duration`, and updates `media_clips` where `stream_video_id = uid`.

### 4.3 TikTok-Style Vertical Swipe Player (`/[slug]`)
- Renders Cover & Welcome screen (couple names, event date, WCC brand logo, PIN gate + optional Guest Mode entry).
- Inside gallery: Dual-Tab navigation:
  - **Tab 1: Ready-to-Post (`edited`)**: Vertical swipe feed with **"Copy Caption & Vendor Tags"** (auto-appends IG/TikTok handles from `project_vendors` if not already present) and **"Download Original"**.
  - **Tab 2: Raw Moments (`raw`)**: Rundown category filter pills (`All`, each rundown title, `BTS/Uncategorized`) + vertical swipe feed.
- **Vertical Player (`hls.js`)**:
  - Uses CSS `snap-y snap-mandatory h-dvh overflow-y-scroll`.
  - Uses `IntersectionObserver` to track active index `N`.
  - Keeps only indices `[N-1, N, N+1]` mounted with `<video>` elements; destroys `hls.js` instances outside `[N-1, N+2]`.
  - Pre-buffers `N+1` using `hls.js` (`maxBufferLength: 3`, `maxMaxBufferLength: 6`, `autoStartLoad: true`) and fetches playlist/metadata only for `N+2`, falling back to native `<video src>` on Safari where `video.canPlayType('application/vnd.apple.mpegurl')` is truthy or when playing local MP4 stream fallback.

### 4.4 Go Streaming ZIP Worker (`services/zip-worker`)
- Endpoint: `GET /stream-zip?projectId={uuid}&token={jwt}&scope=raw|all`
- Auth: Next.js endpoint `POST /api/gallery/[slug]/download-token` (requires verified PIN cookie) mints an HS256 JWT (`sub: slug`, `projectId`, `scope`, `exp: now + 15m`).
- Go handler verifies JWT signature (`ZIP_JWT_SECRET`), checks `projectId` match and `projects.expires_at > NOW()`, queries `media_clips` (`clip_type = 'raw'` by default or all when `scope=all`), streams each `r2_object_key` sequentially via `s3Client.GetObject` into `zip.NewWriter(w)` using `zip.Store` compression method (`Method: zip.Store`) and `Modified` timestamp from `recorded_at`/`created_at`.
- Deduplicates duplicate filenames inside the archive (e.g., `clip.mp4`, `clip (2).mp4`) and writes directly to `http.ResponseWriter` with `Content-Type: application/zip` and `Content-Disposition: attachment; filename="{slug}-raw-clips.zip"`.

---

## 5. Verification Criteria

1. **Database & Domain Unit Tests (`vitest`)**:
   - Rundown timestamp matcher across normal windows, cross-midnight windows, timezone offsets, and unmatched fallback.
   - Credit deduction, `sla_deadline` calculation, PIN hashing/verification, JWT signing, and caption vendor-tag builder.
2. **Go Worker Tests (`go test ./...`)**:
   - JWT rejection on invalid/expired/mismatched `projectId` token (`401`/`403`).
   - Streaming ZIP response reader test verifying valid ZIP directory and exact byte-for-byte payload integrity from a mock S3 server without temp disk writes.
3. **API & Build Verification**:
   - `npx tsc --noEmit` and `npm run build` pass with zero errors.
   - Live integration against Docker PostgreSQL + MinIO + Go `zip-worker`: create WCC user, create project + rundown + vendors, multipart upload video, verify PIN, toggle favorite, stream ZIP download, verify extracted file bytes match original upload.
4. **End-to-End UI Verification (Playwright via Microsoft Edge `msedge`)**:
   - Dashboard project creation + drag-and-drop upload -> Client gallery Cover -> Guest Mode blocks download -> PIN unlock enables favorite + caption copy + single download + ZIP download trigger.
