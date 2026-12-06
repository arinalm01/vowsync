# VowSync (Phases 1–5) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the VowSync Wedding Content Creator platform (Phases 1–5): Next.js 15 Web Gallery & WCC Creator Dashboard, PostgreSQL/Supabase schema, Dual-Mode S3/R2 Multipart Upload & Cloudflare Stream/Local playback adapters, and the Go on-the-fly ZIP streaming microservice.

**Architecture:** Isolated monorepo (`apps/web` + `services/zip-worker` + `supabase/migrations` + `infra/docker-compose.yml`). External dependencies (PostgreSQL/Supabase, R2/MinIO, Cloudflare Stream/Local) sit behind TypeScript adapter interfaces switched by `VOWSYNC_MODE=local|cloud`, sharing a single PostgreSQL database and HS256 `ZIP_JWT_SECRET` between Next.js and Go.

**Tech Stack:** Node.js v24, Next.js 15 (App Router, TypeScript), Tailwind CSS v4, Lucide React, `hls.js`, `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`, `@supabase/supabase-js`, `pg`, `jose`, Vitest, Playwright (`msedge`), Go 1.23+, `aws-sdk-go-v2`, `golang-jwt/jwt/v5`, `jackc/pgx/v5`, Docker (PostgreSQL 16 + MinIO).

**Spec:** [docs/superpowers/specs/2026-12-06-vowsync-phase1-5-design.md](../specs/2026-12-06-vowsync-phase1-5-design.md)

## Global Constraints

- **Node.js / Next.js:** Use Next.js App Router + TypeScript strict mode (`tsc --noEmit` must pass with 0 errors).
- **Browser Rule:** Do NOT install Chrome or Chromium; Playwright must use installed Microsoft Edge (`channel: 'msedge'`).
- **Database Schema Parity:** Implement all 5 tables (`users`, `projects`, `rundowns`, `media_clips`, `project_vendors`) with `client_pin_hash`, `timezone` (default `'Asia/Jakarta'`), `password_hash`, `supabase_auth_id`, and `upload_status`.
- **Reserved Slugs:** Reject `login`, `register`, `dashboard`, `api`, `health`, `_next` on project creation/update with HTTP `400`.
- **Multipart Upload:** Fixed 5 MB (`5242880` bytes) part size, presigned `UploadPart` URLs, auto-matching `recordedAt` against `rundowns` in `projects.timezone` (handling cross-midnight `end_time < start_time`).
- **Guest Mode vs PIN:** Guest Mode allows playback only; Favorite toggle, Single Download, Download Original, and ZIP Download return HTTP `403` until PIN verified.
- **Expiry:** Projects past `expires_at` or `status = 'expired'` return HTTP `410`.
- **Go ZIP Worker:** Stream via `zip.Store` (no Deflate CPU overhead on video) directly to `http.ResponseWriter` with zero temp disk usage and deduplicated filenames.

---

### Task 1: Environment Bootstrap, Git Init, Docker Infra, & Database Migration

**Files:**
- Create: `.gitignore`
- Create: `.env.example`
- Create: `infra/docker-compose.yml`
- Create: `supabase/migrations/0001_initial_schema.sql`

**Interfaces:**
- Produces: Running PostgreSQL 16 (`localhost:5432` or next free port), running MinIO (`localhost:9000` API / `9001` console) with bucket `vowsync-media`, initialized `.git`, installed `go` CLI, and applied 5-table schema.

- [ ] **Step 1: Initialize Git repository and verify/install Go CLI**

Run in PowerShell:
```powershell
git init
if (-not (Get-Command go -ErrorAction SilentlyContinue)) {
  winget install --id GoLang.Go -e --accept-package-agreements --accept-source-agreements
}
```
Verify `go version` (refresh PATH in session if newly installed: `$env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")`).

- [ ] **Step 2: Write `.gitignore` and `.env.example`**

`.gitignore`:
```gitignore
node_modules/
.next/
.env
.env.local
dist/
coverage/
playwright-report/
test-results/
*.exe
*.log
```

`.env.example`:
```dotenv
VOWSYNC_MODE=local

# Database (Local Docker Postgres or Supabase Postgres connection string)
DATABASE_URL=postgres://vowsync:vowsync_dev_pass@localhost:5432/vowsync

# Supabase (Cloud mode)
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

# S3 / Cloudflare R2 / MinIO
S3_ENDPOINT=http://localhost:9000
S3_REGION=auto
S3_BUCKET=vowsync-media
S3_ACCESS_KEY_ID=minioadmin
S3_SECRET_ACCESS_KEY=minioadmin123
S3_FORCE_PATH_STYLE=true

# Cloudflare Stream (Cloud mode)
CLOUDFLARE_ACCOUNT_ID=
CLOUDFLARE_STREAM_API_TOKEN=
CLOUDFLARE_STREAM_WEBHOOK_SECRET=

# Auth & Shared Service Secrets
AUTH_JWT_SECRET=dev-auth-secret-change-in-production-min-32-chars
ZIP_JWT_SECRET=dev-zip-secret-change-in-production-min-32-chars
NEXT_PUBLIC_ZIP_WORKER_URL=http://localhost:8080
ZIP_WORKER_PORT=8080
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

- [ ] **Step 3: Write `infra/docker-compose.yml` (check ports `5432`, `9000`, `9001` before starting)**

```yaml
services:
  postgres:
    image: postgres:16-alpine
    container_name: vowsync-postgres
    environment:
      POSTGRES_USER: vowsync
      POSTGRES_PASSWORD: vowsync_dev_pass
      POSTGRES_DB: vowsync
    ports:
      - "5432:5432"
    volumes:
      - vowsync_pgdata:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U vowsync -d vowsync"]
      interval: 3s
      timeout: 3s
      retries: 10

  minio:
    image: minio/minio:latest
    container_name: vowsync-minio
    command: server /data --console-address ":9001"
    environment:
      MINIO_ROOT_USER: minioadmin
      MINIO_ROOT_PASSWORD: minioadmin123
    ports:
      - "9000:9000"
      - "9001:9001"
    volumes:
      - vowsync_miniodata:/data

  minio-init:
    image: minio/mc:latest
    depends_on:
      - minio
    entrypoint: >
      /bin/sh -c "
      until mc alias set local http://minio:9000 minioadmin minioadmin123; do sleep 2; done;
      mc mb --ignore-existing local/vowsync-media;
      mc anonymous set none local/vowsync-media;
      exit 0;
      "

volumes:
  vowsync_pgdata:
  vowsync_miniodata:
```

- [ ] **Step 4: Write `supabase/migrations/0001_initial_schema.sql`**

```sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Users (WCC Accounts)
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash TEXT,
    supabase_auth_id UUID UNIQUE,
    brand_name VARCHAR(255) NOT NULL,
    brand_logo_url TEXT,
    subscription_tier VARCHAR(50) NOT NULL DEFAULT 'pay_per_event'
        CHECK (subscription_tier IN ('free', 'pay_per_event', 'pro')),
    credits_remaining INT NOT NULL DEFAULT 2,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Wedding Projects
CREATE TABLE IF NOT EXISTS projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    couple_names VARCHAR(255) NOT NULL,
    event_date DATE NOT NULL,
    timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Jakarta',
    slug VARCHAR(255) UNIQUE NOT NULL,
    client_pin_hash TEXT NOT NULL,
    guest_mode_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    sla_deadline TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days'),
    total_size_bytes BIGINT NOT NULL DEFAULT 0,
    status VARCHAR(50) NOT NULL DEFAULT 'active'
        CHECK (status IN ('draft', 'uploading', 'delivered', 'expired', 'active')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Rundown / Categories
CREATE TABLE IF NOT EXISTS rundowns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    title VARCHAR(100) NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    sort_order INT NOT NULL DEFAULT 0
);

-- 4. Video Clips (Raw & Edited)
CREATE TABLE IF NOT EXISTS media_clips (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    rundown_id UUID REFERENCES rundowns(id) ON DELETE SET NULL,
    clip_type VARCHAR(20) NOT NULL CHECK (clip_type IN ('raw', 'edited')),
    file_name VARCHAR(255) NOT NULL,
    r2_object_key TEXT NOT NULL,
    stream_video_id VARCHAR(255),
    hls_playback_url TEXT,
    thumbnail_url TEXT,
    duration_seconds DOUBLE PRECISION,
    file_size_bytes BIGINT NOT NULL,
    recorded_at TIMESTAMPTZ,
    is_favorited BOOLEAN NOT NULL DEFAULT FALSE,
    caption_text TEXT,
    upload_status VARCHAR(20) NOT NULL DEFAULT 'ready'
        CHECK (upload_status IN ('uploading', 'processing', 'ready', 'failed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Wedding Vendors (For Auto-Credit)
CREATE TABLE IF NOT EXISTS project_vendors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    role VARCHAR(100) NOT NULL,
    vendor_name VARCHAR(255) NOT NULL,
    instagram_handle VARCHAR(100),
    tiktok_handle VARCHAR(100)
);

CREATE INDEX IF NOT EXISTS idx_projects_user_id ON projects(user_id);
CREATE INDEX IF NOT EXISTS idx_rundowns_project_sort ON rundowns(project_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_media_clips_project_type ON media_clips(project_id, clip_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_media_clips_stream_id ON media_clips(stream_video_id);
CREATE INDEX IF NOT EXISTS idx_project_vendors_project ON project_vendors(project_id);
```

- [ ] **Step 5: Boot Docker infra and apply migration**

Copy `.env.example` to `.env`, run `docker compose -f infra/docker-compose.yml up -d`, wait for Postgres healthy, then execute `0001_initial_schema.sql` via `docker exec -i vowsync-postgres psql -U vowsync -d vowsync`.
Verify tables exist:
```powershell
docker exec vowsync-postgres psql -U vowsync -d vowsync -c "\dt"
```
Expected: 5 tables listed (`users`, `projects`, `rundowns`, `media_clips`, `project_vendors`).

- [ ] **Step 6: Commit Task 1**

```powershell
git add .gitignore .env.example infra/docker-compose.yml supabase/migrations/0001_initial_schema.sql
git commit -m "chore: bootstrap infra, docker postgres/minio, and initial schema"
```

---

### Task 2: Scaffold `apps/web` (Next.js 15 + TypeScript + Tailwind + Vitest) & Config/DB Layer

**Files:**
- Create: `apps/web/package.json`
- Create: `apps/web/tsconfig.json`
- Create: `apps/web/next.config.ts`
- Create: `apps/web/postcss.config.mjs`
- Create: `apps/web/vitest.config.ts`
- Create: `apps/web/src/lib/config/env.ts`
- Create: `apps/web/src/lib/db/index.ts`
- Test: `apps/web/tests/unit/env.test.ts`

**Interfaces:**
- Produces:
  - `getEnv(): AppEnv`
  - `getPool(): Pool`
  - `withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T>`

- [ ] **Step 1: Initialize `apps/web/package.json` and install dependencies**

`apps/web/package.json`:
```json
{
  "name": "@vowsync/web",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "test:e2e": "playwright test"
  },
  "dependencies": {
    "@aws-sdk/client-s3": "^3.700.0",
    "@aws-sdk/s3-request-presigner": "^3.700.0",
    "@supabase/supabase-js": "^2.47.0",
    "hls.js": "^1.5.18",
    "jose": "^5.9.6",
    "lucide-react": "^0.468.0",
    "next": "^15.1.0",
    "pg": "^8.13.1",
    "react": "^19.0.0",
    "react-dom": "^19.0.0"
  },
  "devDependencies": {
    "@playwright/test": "^1.49.1",
    "@tailwindcss/postcss": "^4.0.0",
    "@types/node": "^22.10.0",
    "@types/pg": "^8.11.10",
    "@types/react": "^19.0.1",
    "@types/react-dom": "^19.0.2",
    "tailwindcss": "^4.0.0",
    "typescript": "^5.7.2",
    "vitest": "^2.1.8"
  }
}
```
Run `npm install` inside `apps/web`.

- [ ] **Step 2: Write `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`, and `vitest.config.ts`**

`apps/web/tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["dom", "dom.iterable", "esnext"],
    "allowJs": true,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "preserve",
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "paths": { "@/*": ["./src/*"] }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

`apps/web/vitest.config.ts`:
```ts
import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    exclude: ["tests/e2e/**"],
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
});
```

- [ ] **Step 3: Write failing test `apps/web/tests/unit/env.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import { parseEnv } from "@/lib/config/env";

describe("parseEnv", () => {
  it("parses valid local mode env", () => {
    const env = parseEnv({
      VOWSYNC_MODE: "local",
      DATABASE_URL: "postgres://u:p@localhost:5432/vowsync",
      S3_ENDPOINT: "http://localhost:9000",
      S3_BUCKET: "vowsync-media",
      S3_ACCESS_KEY_ID: "minioadmin",
      S3_SECRET_ACCESS_KEY: "minioadmin123",
      AUTH_JWT_SECRET: "a".repeat(32),
      ZIP_JWT_SECRET: "b".repeat(32),
    });
    expect(env.mode).toBe("local");
    expect(env.s3ForcePathStyle).toBe(true);
  });

  it("throws when cloud mode lacks Cloudflare Stream credentials", () => {
    expect(() =>
      parseEnv({
        VOWSYNC_MODE: "cloud",
        DATABASE_URL: "postgres://u:p@db.supabase.co:5432/postgres",
        S3_ENDPOINT: "https://acc.r2.cloudflarestorage.com",
        S3_BUCKET: "vowsync-media",
        S3_ACCESS_KEY_ID: "key",
        S3_SECRET_ACCESS_KEY: "secret",
        AUTH_JWT_SECRET: "a".repeat(32),
        ZIP_JWT_SECRET: "b".repeat(32),
      })
    ).toThrow(/CLOUDFLARE_ACCOUNT_ID/);
  });
});
```

- [ ] **Step 4: Run test to verify failure**

Run: `cd apps/web; npx vitest run tests/unit/env.test.ts`
Expected: FAIL (`Cannot find module '@/lib/config/env'`).

- [ ] **Step 5: Implement `apps/web/src/lib/config/env.ts` and `apps/web/src/lib/db/index.ts`**

`apps/web/src/lib/config/env.ts`:
```ts
export type VowSyncMode = "local" | "cloud";

export interface AppEnv {
  mode: VowSyncMode;
  databaseUrl: string;
  s3Endpoint: string;
  s3Region: string;
  s3Bucket: string;
  s3AccessKeyId: string;
  s3SecretAccessKey: string;
  s3ForcePathStyle: boolean;
  cloudflareAccountId: string;
  cloudflareStreamApiToken: string;
  cloudflareStreamWebhookSecret: string;
  authJwtSecret: string;
  zipJwtSecret: string;
  zipWorkerUrl: string;
  appUrl: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
}

function requireVar(raw: Record<string, string | undefined>, key: string): string {
  const val = raw[key]?.trim();
  if (!val) throw new Error(`Missing required environment variable: ${key}`);
  return val;
}

export function parseEnv(raw: Record<string, string | undefined> = process.env): AppEnv {
  const mode = (raw.VOWSYNC_MODE?.trim() || "local") as VowSyncMode;
  if (mode !== "local" && mode !== "cloud") {
    throw new Error(`Invalid VOWSYNC_MODE: ${mode}`);
  }

  const env: AppEnv = {
    mode,
    databaseUrl: requireVar(raw, "DATABASE_URL"),
    s3Endpoint: requireVar(raw, "S3_ENDPOINT"),
    s3Region: raw.S3_REGION?.trim() || "auto",
    s3Bucket: requireVar(raw, "S3_BUCKET"),
    s3AccessKeyId: requireVar(raw, "S3_ACCESS_KEY_ID"),
    s3SecretAccessKey: requireVar(raw, "S3_SECRET_ACCESS_KEY"),
    s3ForcePathStyle: raw.S3_FORCE_PATH_STYLE ? raw.S3_FORCE_PATH_STYLE === "true" : mode === "local",
    cloudflareAccountId: raw.CLOUDFLARE_ACCOUNT_ID?.trim() || "",
    cloudflareStreamApiToken: raw.CLOUDFLARE_STREAM_API_TOKEN?.trim() || "",
    cloudflareStreamWebhookSecret: raw.CLOUDFLARE_STREAM_WEBHOOK_SECRET?.trim() || "",
    authJwtSecret: requireVar(raw, "AUTH_JWT_SECRET"),
    zipJwtSecret: requireVar(raw, "ZIP_JWT_SECRET"),
    zipWorkerUrl: raw.NEXT_PUBLIC_ZIP_WORKER_URL?.trim() || "http://localhost:8080",
    appUrl: raw.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000",
    supabaseUrl: raw.NEXT_PUBLIC_SUPABASE_URL?.trim() || "",
    supabaseAnonKey: raw.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || "",
    supabaseServiceRoleKey: raw.SUPABASE_SERVICE_ROLE_KEY?.trim() || "",
  };

  if (mode === "cloud") {
    if (!env.cloudflareAccountId) throw new Error("Missing required environment variable: CLOUDFLARE_ACCOUNT_ID");
    if (!env.cloudflareStreamApiToken) throw new Error("Missing required environment variable: CLOUDFLARE_STREAM_API_TOKEN");
    if (!env.cloudflareStreamWebhookSecret) throw new Error("Missing required environment variable: CLOUDFLARE_STREAM_WEBHOOK_SECRET");
  }

  return env;
}

let cachedEnv: AppEnv | null = null;
export function getEnv(): AppEnv {
  if (!cachedEnv) cachedEnv = parseEnv(process.env);
  return cachedEnv;
}
```

`apps/web/src/lib/db/index.ts`:
```ts
import { Pool, type PoolClient } from "pg";
import { getEnv } from "@/lib/config/env";

declare global {
  // eslint-disable-next-line no-var
  var __vowsyncPgPool: Pool | undefined;
}

export function getPool(): Pool {
  if (!globalThis.__vowsyncPgPool) {
    globalThis.__vowsyncPgPool = new Pool({
      connectionString: getEnv().databaseUrl,
      max: 15,
    });
  }
  return globalThis.__vowsyncPgPool;
}

export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
```

- [ ] **Step 6: Run test to verify pass & commit**

Run: `cd apps/web; npx vitest run tests/unit/env.test.ts` -> PASS.
Commit: `git add apps/web; git commit -m "feat(web): scaffold Next.js 15 app, env parser, and pg pool"`

---

### Task 3: Auth Crypto, JWT Sessions, & Domain Business Rules (TDD)

**Files:**
- Create: `apps/web/src/lib/auth/crypto.ts`
- Create: `apps/web/src/lib/auth/session.ts`
- Create: `apps/web/src/lib/domain/rundown.ts`
- Create: `apps/web/src/lib/domain/project-rules.ts`
- Create: `apps/web/src/lib/domain/caption.ts`
- Test: `apps/web/tests/unit/auth.test.ts`
- Test: `apps/web/tests/unit/domain.test.ts`

**Interfaces:**
- Produces:
  - `hashSecret(plain: string): Promise<string>` / `verifySecret(plain: string, stored: string): Promise<boolean>`
  - `signWccSession(payload: { userId: string; email: string }): Promise<string>` / `verifyWccSession(token: string)`
  - `signGallerySession(payload: { projectId: string; slug: string; pinVerified: boolean }): Promise<string>` / `verifyGallerySession(token: string)`
  - `signDownloadJwt(payload: { projectId: string; slug: string; scope: 'raw' | 'all' }): Promise<string>`
  - `matchRundownForTimestamp(recordedAt: Date, timezone: string, rundowns: RundownWindow[]): string | null`
  - `isReservedSlug(slug: string): boolean` / `computeDefaultSlaDeadline(eventDate: string, timezone: string): Date`
  - `buildCaptionWithVendors(baseCaption: string, vendors: VendorCredit[]): string`

- [ ] **Step 1: Write failing tests `tests/unit/auth.test.ts` and `tests/unit/domain.test.ts`**

`apps/web/tests/unit/auth.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { hashSecret, verifySecret } from "@/lib/auth/crypto";
import { signDownloadJwt, verifyDownloadJwt } from "@/lib/auth/session";

describe("crypto & jwt", () => {
  it("hashes and verifies PINs with scrypt", async () => {
    const hash = await hashSecret("2412");
    expect(hash).not.toBe("2412");
    expect(await verifySecret("2412", hash)).toBe(true);
    expect(await verifySecret("0000", hash)).toBe(false);
  });

  it("signs and verifies short-lived download JWT for Go worker", async () => {
    const secret = "b".repeat(32);
    const token = await signDownloadJwt(
      { projectId: "proj-1", slug: "andi-sinta", scope: "raw" },
      secret
    );
    const claims = await verifyDownloadJwt(token, secret);
    expect(claims.projectId).toBe("proj-1");
    expect(claims.scope).toBe("raw");
  });
});
```

`apps/web/tests/unit/domain.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { matchRundownForTimestamp } from "@/lib/domain/rundown";
import { isReservedSlug, computeDefaultSlaDeadline } from "@/lib/domain/project-rules";
import { buildCaptionWithVendors } from "@/lib/domain/caption";

describe("domain rules", () => {
  const rundowns = [
    { id: "r1", title: "Morning Prep", start_time: "06:00:00", end_time: "09:00:00", sort_order: 1 },
    { id: "r2", title: "Afterparty", start_time: "22:00:00", end_time: "01:30:00", sort_order: 2 },
  ];

  it("matches normal time window using project timezone", () => {
    // 07:30 WIB = 00:30 UTC
    const recorded = new Date("2026-12-10T00:30:00Z");
    expect(matchRundownForTimestamp(recorded, "Asia/Jakarta", rundowns)).toBe("r1");
  });

  it("matches cross-midnight window after 00:00 local time", () => {
    // 00:45 WIB = 17:45 UTC previous day
    const recorded = new Date("2026-12-10T17:45:00Z");
    expect(matchRundownForTimestamp(recorded, "Asia/Jakarta", rundowns)).toBe("r2");
  });

  it("returns null when timestamp falls outside all windows", () => {
    const recorded = new Date("2026-12-10T05:00:00Z"); // 12:00 WIB
    expect(matchRundownForTimestamp(recorded, "Asia/Jakarta", rundowns)).toBeNull();
  });

  it("rejects reserved Next.js top-level slugs", () => {
    expect(isReservedSlug("dashboard")).toBe(true);
    expect(isReservedSlug("api")).toBe(true);
    expect(isReservedSlug("andi-sinta-wedding")).toBe(false);
  });

  it("computes SLA deadline as event_date 23:59:59 local + 24 hours", () => {
    // 2026-12-10 23:59:59 WIB (+07:00) + 24h = 2026-12-11 23:59:59 WIB = 2026-12-11T16:59:59Z
    const sla = computeDefaultSlaDeadline("2026-12-10", "Asia/Jakarta");
    expect(sla.toISOString()).toBe("2026-12-11T16:59:59.000Z");
  });

  it("appends vendor IG/TikTok credits without duplicating existing tags", () => {
    const out = buildCaptionWithVendors("Golden hour vows @mua_rani", [
      { role: "MUA", vendor_name: "Rani", instagram_handle: "@mua_rani", tiktok_handle: null },
      { role: "Venue", vendor_name: "Glasshouse", instagram_handle: "glasshouse.id", tiktok_handle: "@glasshouse.tt" },
    ]);
    expect(out.match(/@mua_rani/g)?.length).toBe(1);
    expect(out).toContain("Venue: @glasshouse.id (TikTok: @glasshouse.tt)");
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run: `cd apps/web; npx vitest run tests/unit/auth.test.ts tests/unit/domain.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `crypto.ts`, `session.ts`, `rundown.ts`, `project-rules.ts`, and `caption.ts`**

Implement `scrypt` hashing (`crypto.scrypt` + `crypto.timingSafeEqual`), `jose` HS256 JWT helpers (`SignJWT`/`jwtVerify`), `Intl.DateTimeFormat` timezone clock converter for `rundown.ts`, reserved-slug & `Intl` timezone offset resolver for `project-rules.ts`, and vendor caption formatter in `caption.ts`.

- [ ] **Step 4: Run tests to verify pass & commit**

Run: `cd apps/web; npx vitest run tests/unit/auth.test.ts tests/unit/domain.test.ts` -> PASS.
Commit: `git add apps/web/src/lib apps/web/tests/unit; git commit -m "feat(web): add auth crypto, JWT sessions, and rundown/SLA/caption domain logic"`

---

### Task 4: Dual-Mode Storage (`R2` / `MinIO`) & Stream (`Cloudflare Stream` / `Local`) Adapters

**Files:**
- Create: `apps/web/src/lib/storage/types.ts`
- Create: `apps/web/src/lib/storage/s3-provider.ts`
- Create: `apps/web/src/lib/stream/types.ts`
- Create: `apps/web/src/lib/stream/cloudflare-stream.ts`
- Create: `apps/web/src/lib/stream/local-stream.ts`
- Create: `apps/web/src/lib/stream/index.ts`
- Test: `apps/web/tests/unit/adapters.test.ts`

**Interfaces:**
- Produces:
  - `MULTIPART_CHUNK_SIZE = 5 * 1024 * 1024`
  - `createStorageProvider(env?: AppEnv): StorageProvider` (`initMultipart`, `completeMultipart`, `abortMultipart`, `getSignedDownloadUrl`, `getObjectStream`)
  - `createStreamProvider(env?: AppEnv): StreamProvider` (`ingestClip`, `verifyWebhookSignature`)

- [ ] **Step 1: Write failing tests in `tests/unit/adapters.test.ts`**

Test:
1. `computePartCount(fileSize)` returns `1` for `<= 5MB`, `3` for `12MB`.
2. `verifyCloudflareWebhookSignature(rawBody, header, secret)` accepts valid `time=...,sig1=...` HMAC-SHA256 and rejects tampered signatures.
3. `LocalStreamProvider.ingestClip` returns immediate `uploadStatus: "ready"` and `hlsPlaybackUrl: "/api/media/{clipId}/stream"`.

- [ ] **Step 2: Run test to verify failure**

Run: `cd apps/web; npx vitest run tests/unit/adapters.test.ts` -> FAIL.

- [ ] **Step 3: Implement storage & stream adapters**

`s3-provider.ts` uses `@aws-sdk/client-s3` (`CreateMultipartUploadCommand`, `UploadPartCommand`, `CompleteMultipartUploadCommand`, `AbortMultipartUploadCommand`, `GetObjectCommand`) with `getSignedUrl`.
`cloudflare-stream.ts` calls `POST https://api.cloudflare.com/client/v4/accounts/{accountId}/stream/copy` with short-lived R2 Presigned GET URL and verifies HMAC-SHA256 webhook header.
`local-stream.ts` returns `/api/media/{clipId}/stream` with `uploadStatus: "ready"`.

- [ ] **Step 4: Run test to verify pass & commit**

Run: `cd apps/web; npx vitest run tests/unit/adapters.test.ts` -> PASS.
Commit: `git add apps/web/src/lib/storage apps/web/src/lib/stream apps/web/tests/unit/adapters.test.ts; git commit -m "feat(web): add dual-mode S3/R2 multipart and Cloudflare/local stream adapters"`

---

### Task 5: WCC Auth, Projects, Rundowns, & Vendors API Routes

**Files:**
- Create: `apps/web/src/app/api/health/route.ts`
- Create: `apps/web/src/app/api/auth/register/route.ts`
- Create: `apps/web/src/app/api/auth/login/route.ts`
- Create: `apps/web/src/app/api/auth/logout/route.ts`
- Create: `apps/web/src/app/api/auth/me/route.ts`
- Create: `apps/web/src/app/api/projects/route.ts`
- Create: `apps/web/src/app/api/projects/[id]/route.ts`
- Create: `apps/web/src/app/api/projects/[id]/rundowns/route.ts`
- Create: `apps/web/src/app/api/projects/[id]/vendors/route.ts`
- Test: `apps/web/tests/integration/projects-api.test.ts`

- [ ] **Step 1: Write integration test `tests/integration/projects-api.test.ts`**

Tests against real Docker Postgres (`DATABASE_URL` from `.env`):
1. Register WCC (`pay_per_event`, default `credits_remaining = 2`) & login.
2. Create project (`slug: "andi-sinta-test"`): decrements `credits_remaining` to `1`, sets `client_pin_hash` (never returning PIN in JSON).
3. Attempt creating reserved slug `"dashboard"` -> returns HTTP `400`.
4. Add rundown (`Morning Prep`, `06:00`–`09:00`) and vendor (`MUA`, `@mua_test`).
5. Deplete credits to `0` -> third project creation returns HTTP `402`.

- [ ] **Step 2: Run integration test to verify failure** -> FAIL.

- [ ] **Step 3: Implement auth & project/rundown/vendor route handlers**

Enforce `HttpOnly` WCC session cookie (`vowsync_wcc_session`), transactional credit deduction (`SELECT ... FOR UPDATE` on `users`), reserved slug check, and strict ownership checks (`user_id = session.userId`).

- [ ] **Step 4: Run test to verify pass & commit**

Run: `cd apps/web; npx vitest run tests/integration/projects-api.test.ts` -> PASS.
Commit: `git add apps/web/src/app/api apps/web/tests/integration/projects-api.test.ts; git commit -m "feat(web): implement WCC auth and project/rundown/vendor API routes"`

---

### Task 6: Multipart Upload (5 MB Chunks), Media Stream Proxy, & Stream Webhook Routes

**Files:**
- Create: `apps/web/src/app/api/uploads/multipart/init/route.ts`
- Create: `apps/web/src/app/api/uploads/multipart/complete/route.ts`
- Create: `apps/web/src/app/api/uploads/multipart/abort/route.ts`
- Create: `apps/web/src/app/api/media/[id]/stream/route.ts`
- Create: `apps/web/src/app/api/webhooks/cloudflare-stream/route.ts`
- Test: `apps/web/tests/integration/upload-flow.test.ts`

- [ ] **Step 1: Write integration test `tests/integration/upload-flow.test.ts`**

Tests against real Postgres + MinIO:
1. Call `POST /api/uploads/multipart/init` with `recordedAt` inside rundown window -> returns `uploadId`, `objectKey`, `matchedRundownId`, and presigned `UploadPart` URL.
2. `PUT` a sample MP4 byte buffer to the presigned MinIO URL and capture `ETag`.
3. Call `POST /api/uploads/multipart/complete` -> creates `media_clips` row with `rundown_id` populated, updates `projects.total_size_bytes`, sets `hls_playback_url`.
4. Verify `GET /api/media/[id]/stream` streams bytes back (`200`/`206` Range support).
5. Test `/api/webhooks/cloudflare-stream` updates `hls_playback_url` and `upload_status = 'ready'` on valid HMAC signature and rejects invalid signature with `401`.

- [ ] **Step 2: Run test to verify failure** -> FAIL.

- [ ] **Step 3: Implement upload init/complete/abort, media Range proxy, and webhook routes**

- [ ] **Step 4: Run test to verify pass & commit**

Run: `cd apps/web; npx vitest run tests/integration/upload-flow.test.ts` -> PASS.
Commit: `git add apps/web/src/app/api/uploads apps/web/src/app/api/media apps/web/src/app/api/webhooks apps/web/tests/integration/upload-flow.test.ts; git commit -m "feat(web): add 5MB multipart upload, local media range proxy, and stream webhook"`

---

### Task 7: Client Gallery API Routes (Cover, PIN Verify, Clips, Favorite, Single Download, Download Token)

**Files:**
- Create: `apps/web/src/app/api/gallery/[slug]/route.ts`
- Create: `apps/web/src/app/api/gallery/[slug]/verify-pin/route.ts`
- Create: `apps/web/src/app/api/gallery/[slug]/clips/route.ts`
- Create: `apps/web/src/app/api/gallery/[slug]/clips/[clipId]/favorite/route.ts`
- Create: `apps/web/src/app/api/gallery/[slug]/clips/[clipId]/download/route.ts`
- Create: `apps/web/src/app/api/gallery/[slug]/download-token/route.ts`
- Test: `apps/web/tests/integration/gallery-api.test.ts`

- [ ] **Step 1: Write integration test `tests/integration/gallery-api.test.ts`**

Tests:
1. `GET /api/gallery/[slug]` never exposes `client_pin_hash`.
2. In Guest Mode (no PIN cookie): `GET /api/gallery/[slug]/clips` returns playable clips with formatted caption + vendor tags; `POST .../favorite`, `GET .../download`, and `POST .../download-token` return `403`.
3. `POST .../verify-pin` with wrong PIN returns `401`; correct PIN sets `vowsync_gallery_{slug}` cookie.
4. With PIN cookie: `POST .../favorite` toggles `is_favorited`, `GET .../download` returns presigned S3 attachment URL, `POST .../download-token` returns valid HS256 JWT + `zipWorkerUrl`.
5. Expired project returns `410`.

- [ ] **Step 2: Run test to verify failure** -> FAIL.

- [ ] **Step 3: Implement all 6 gallery API routes**

- [ ] **Step 4: Run test to verify pass & commit**

Run: `cd apps/web; npx vitest run tests/integration/gallery-api.test.ts` -> PASS.
Commit: `git add apps/web/src/app/api/gallery apps/web/tests/integration/gallery-api.test.ts; git commit -m "feat(web): implement client gallery API with PIN gate, guest watch-only, and download JWT"`

---

### Task 8: Go Streaming ZIP Worker (`services/zip-worker`)

**Files:**
- Create: `services/zip-worker/go.mod`
- Create: `services/zip-worker/cmd/zipworker/main.go`
- Create: `services/zip-worker/internal/auth/jwt.go`
- Create: `services/zip-worker/internal/db/queries.go`
- Create: `services/zip-worker/internal/storage/s3.go`
- Create: `services/zip-worker/internal/zipstream/handler.go`
- Test: `services/zip-worker/internal/zipstream/handler_test.go`

**Interfaces:**
- Produces: `GET /health` and `GET /stream-zip?projectId={uuid}&token={jwt}&scope=raw|all` HTTP handlers.

- [ ] **Step 1: Initialize `services/zip-worker/go.mod` and write failing test `handler_test.go`**

```go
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
}
```

- [ ] **Step 2: Run `go test ./...` to verify failure** -> FAIL.

- [ ] **Step 3: Implement Go modules (`jwt.go`, `queries.go`, `s3.go`, `handler.go`, `main.go`)**

- `handler.go` sets `Content-Type: application/zip`, `Content-Disposition: attachment; filename="<slug>-raw-clips.zip"`, streams each object with `zip.FileHeader{Name: uniqueName, Method: zip.Store, Modified: clip.RecordedAt}` via `io.CopyBuffer` using a reusable 32 KB buffer, and logs stream errors safely.
- `main.go` loads `.env`/environment, checks `ZIP_WORKER_PORT` (`8080`), wires CORS for `NEXT_PUBLIC_APP_URL`, connects `pgxpool` & `aws-sdk-go-v2` S3 client (supporting `S3_ENDPOINT` + `UsePathStyle` for MinIO/R2), and starts `http.Server` with graceful shutdown.

- [ ] **Step 4: Run `go test ./...` to verify pass & commit**

Run: `cd services/zip-worker; go test -v ./...` -> PASS.
Commit: `git add services/zip-worker; git commit -m "feat(zip-worker): implement Go zero-disk streaming ZIP microservice"`

---

### Task 9: Client Web Gallery UI (`/[slug]`) — Cover, PIN/Guest Gate, Dual-Tab, TikTok Vertical Swipe Player

**Files:**
- Create: `apps/web/src/app/layout.tsx`
- Create: `apps/web/src/app/globals.css`
- Create: `apps/web/src/app/page.tsx`
- Create: `apps/web/src/app/[slug]/page.tsx`
- Create: `apps/web/src/lib/domain/player-window.ts`
- Create: `apps/web/src/components/gallery/CoverScreen.tsx`
- Create: `apps/web/src/components/gallery/PinModal.tsx`
- Create: `apps/web/src/components/gallery/GalleryShell.tsx`
- Create: `apps/web/src/components/gallery/VerticalSwipePlayer.tsx`
- Create: `apps/web/src/components/gallery/CaptionSheet.tsx`
- Test: `apps/web/tests/unit/player-window.test.ts`

- [ ] **Step 1: Write failing unit test `tests/unit/player-window.test.ts` for sliding video window & prefetch plan**

Test `computePlayerWindow(activeIndex, total)`:
- `mountedIndices`: `[N-1, N, N+1]` clamped to `[0, total-1]`
- `prebufferIndex`: `N+1` (3s HLS buffer)
- `manifestPrefetchIndex`: `N+2`

- [ ] **Step 2: Run test to verify failure** -> FAIL.

- [ ] **Step 3: Implement `player-window.ts` and Gallery UI components**

- Editorial luxury wedding aesthetic (warm alabaster/obsidian dark theater player, Playfair Display/serif cover typography paired with clean geometric sans UI controls, crisp touch targets `>= 44px`).
- `CoverScreen`: Couple names, event date, WCC brand logo, "Enter with PIN" & "Watch as Guest" buttons.
- `GalleryShell`: Top Dual-Tab bar (`Ready-to-Post` vs `Raw Moments`), Rundown filter pills on `Raw Moments`, "Download All Raw Clips (ZIP)" CTA calling `POST /api/gallery/[slug]/download-token` and navigating to Go `zip-worker`.
- `VerticalSwipePlayer`: `snap-y snap-mandatory h-dvh overflow-y-scroll`, `IntersectionObserver`, `hls.js` (`maxBufferLength: 3`, `maxMaxBufferLength: 6`) for `N+1`, native HLS fallback on Safari, direct `<video>` fallback for local MP4 stream, favorite heart toggle, single-clip download, and `CaptionSheet` ("Copy Caption & Vendor Tags").

- [ ] **Step 4: Run tests & `tsc --noEmit`, then commit**

Run: `cd apps/web; npx vitest run tests/unit/player-window.test.ts; npx tsc --noEmit` -> PASS.
Commit: `git add apps/web/src; git commit -m "feat(web): build mobile-first client gallery and TikTok-style HLS vertical player"`

---

### Task 10: WCC Creator Dashboard UI (`/login` & `/dashboard`)

**Files:**
- Create: `apps/web/src/app/(auth)/login/page.tsx`
- Create: `apps/web/src/app/dashboard/page.tsx`
- Create: `apps/web/src/app/dashboard/projects/[id]/page.tsx`
- Create: `apps/web/src/components/dashboard/CreateProjectForm.tsx`
- Create: `apps/web/src/components/dashboard/RundownManager.tsx`
- Create: `apps/web/src/components/dashboard/VendorManager.tsx`
- Create: `apps/web/src/components/dashboard/MultipartDropzone.tsx`
- Create: `apps/web/src/components/dashboard/SlaCountdown.tsx`

- [ ] **Step 1: Implement `/login` (WCC Sign In / Register) and `/dashboard` (Project List + Credits + Create Project)**

- [ ] **Step 2: Implement `/dashboard/projects/[id]`**

- Live `SlaCountdown` (24h H+1 countdown badge + expiry date).
- `RundownManager` (add/view time slots e.g. Morning Prep, Akad, Reception).
- `VendorManager` (add MUA, Venue, Attire, Decor IG/TikTok handles).
- `MultipartDropzone` (drag-and-drop multiple `.mp4`/`.mov` files, reads `file.lastModified` as `recordedAt`, slices 5 MB chunks, uploads to presigned URLs with per-file progress bar & retry, calls `/api/uploads/multipart/complete`).
- Share Gallery URL button + copyable client link (`/{slug}`).

- [ ] **Step 3: Verify TypeScript & Next.js build**

Run: `cd apps/web; npx tsc --noEmit; npm run build` -> PASS with 0 errors.
Commit: `git add apps/web/src; git commit -m "feat(web): implement WCC creator dashboard, rundown/vendor managers, and multipart dropzone"`

---

### Task 11: End-to-End Verification (Live Stack + Playwright Edge Test)

**Files:**
- Create: `apps/web/playwright.config.ts`
- Create: `apps/web/tests/e2e/vowsync.spec.ts`

- [ ] **Step 1: Configure `apps/web/playwright.config.ts` using Microsoft Edge (`channel: 'msedge'`)**

```ts
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 60_000,
  use: {
    baseURL: "http://localhost:3000",
    channel: "msedge",
    headless: true,
  },
});
```

- [ ] **Step 2: Write `apps/web/tests/e2e/vowsync.spec.ts`**

End-to-end scenario against live Postgres + MinIO + Next.js + Go `zip-worker`:
1. Register WCC at `/login`, create project (`couple_names`, `client_pin: "2412"`, `slug`) on `/dashboard`.
2. Add a rundown & vendor (`@mua_e2e`).
3. Upload a valid synthetic MP4 buffer via `MultipartDropzone` (`raw` + `edited` clip).
4. Open `/{slug}`, verify Cover Screen, enter **Guest Mode**: verify video renders and favorite/download prompts PIN unlock (HTTP `403`).
5. Unlock with PIN `"2412"`: favorite clip, switch tabs (`Ready-to-Post` <-> `Raw Moments`), copy caption with `@mua_e2e`, trigger ZIP download and assert HTTP `200` `application/zip` from Go worker.

- [ ] **Step 3: Run full verification suite**

1. `cd services/zip-worker; go test -v ./...`
2. `cd apps/web; npx tsc --noEmit; npx vitest run; npm run build`
3. Start Next.js (`npm run start`) + Go `zip-worker` (`go run ./cmd/zipworker`) and run `npx playwright test` (verify all E2E assertions pass, then clean up background servers).

- [ ] **Step 4: Final Commit**

```powershell
git add apps/web/playwright.config.ts apps/web/tests/e2e/vowsync.spec.ts
git commit -m "test: add Playwright Edge end-to-end verification across Next.js and Go zip-worker"
```
