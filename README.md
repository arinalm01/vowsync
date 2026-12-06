# VowSync (Wedding Content Creator Platform)

Phases 1–5 implementation of [project_blueprint_specification_antigravity.md](./project_blueprint_specification_antigravity.md):
- **Web Gallery & WCC Dashboard (`apps/web`)**: Next.js 15 App Router, TypeScript, Tailwind CSS v4, `hls.js`, `@aws-sdk/client-s3`, `pg`, `jose`.
- **Go ZIP Streaming Worker (`services/zip-worker`)**: Go HTTP microservice using `aws-sdk-go-v2`, `pgx/v5`, `golang-jwt/jwt/v5`, and `archive/zip` (`zip.Store`, zero temp disk).
- **Database Schema (`supabase/migrations/0001_initial_schema.sql`)**: `users`, `projects`, `rundowns`, `media_clips`, and `project_vendors`.

## Environment Modes

Copy `.env.example` to `.env`:
- `VOWSYNC_MODE=local`: PostgreSQL + S3-compatible MinIO + `/api/media/[id]/stream` Range playback fallback.
- `VOWSYNC_MODE=cloud`: Supabase PostgreSQL + Cloudflare R2 + Cloudflare Stream (`/copy` + HMAC webhook).

## Quick Verification Commands

```powershell
# Go ZIP worker tests
cd services/zip-worker
go test -v ./...

# Web typecheck, unit tests, and production build
cd apps/web
npx tsc --noEmit
npx vitest run tests/unit
npm run build
```
