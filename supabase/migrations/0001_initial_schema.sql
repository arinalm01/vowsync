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
