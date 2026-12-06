# Project Blueprint: VowSync (Wedding Content Creator Platform)

## 1. Project Overview & Core Value Proposition
**VowSync** adalah platform terpadu (Mobile + Web Gallery) yang dirancang khusus untuk **Wedding Content Creator (WCC)**. Aplikasi ini memecahkan masalah utama WCC di lapangan: manajemen ratusan klip video vertikal, sinkronisasi *rundown* acara, dan pengiriman hasil akhir **H+1 (24-Hour Express Delivery)** tanpa kompresi (kualitas asli 4K/1080p 60fps) dengan pengalaman menonton ala TikTok/Reels bagi pengantin.

### Target Users:
1. **WCC (Creator):** Menggunakan aplikasi *mobile* untuk *smart shot-list*, *background upload* otomatis dari lokasi acara, dan manajemen vendor.
2. **Bride & Groom (Client):** Membuka tautan galeri berbasis web (mobile-first) untuk menonton video secara *vertical swipe* tanpa *buffering*, menandai favorit, dan mengunduh *raw* maupun *edited videos* dalam kualitas asli.

---

## 2. Recommended Tech Stack

* **Web Gallery & Creator Dashboard:** Next.js 14+ (App Router), TypeScript, Tailwind CSS, HLS.js (untuk pemutar video adaptif).
* **Mobile App (WCC Field App):** Flutter (Dart) — untuk *single codebase* iOS & Android dengan kemampuan *background upload* dan akses metadata EXIF video.
* **Primary Backend API & Auth:** Node.js (TypeScript) / Next.js API Routes + Supabase (PostgreSQL & Auth/PIN validation).
* **High-Performance ZIP Worker:** Go (Golang) dengan `aws-sdk-go-v2` dan `archive/zip` untuk *on-the-fly ZIP streaming* tanpa membebani disk server.
* **Cloud Storage & Video Streaming:**
  * **Cloudflare R2:** Penyimpanan *original/raw files* (Zero Egress Fee).
  * **Cloudflare Stream:** *Adaptive HLS video transcoding* untuk pemutaran pratinjau instan (*TikTok-style swipe*).

---

## 3. Core Features Specification

### A. 24-Hour Express Delivery Gallery (Client Web App)
1. **Cover & Welcome Screen:**
   * Menampilkan nama pengantin, tanggal acara, branding logo WCC, dan tombol masuk (dengan proteksi 4-6 digit PIN untuk akses unduh penuh, atau *Guest Mode* hanya untuk menonton).
2. **Dual-Tab Navigation:**
   * **Tab 1: Ready-to-Post (Edited):** Berisi 3–10 video editan siap unggah (Reels/TikTok) lengkap dengan tombol **"Copy Caption & Vendor Tags"** dan **"Download Original"**.
   * **Tab 2: Raw Moments (Unedited Clips):** Berisi ratusan klip mentah berdurasi 3–15 detik yang dikelompokkan otomatis berdasarkan kategori *rundown* (*Morning Prep, Ceremony/Akad, Reception, BTS*).
3. **TikTok-Style Vertical Swipe Player:**
   * Pemutar video layar penuh (9:16) dengan navigasi *swipe up/down*.
   * **Pre-fetching:** Saat menonton video ke-$N$, sistem memuat 3 detik pertama dari video ke-$(N+1)$ dan $(N+2)$ agar perpindahan berjalan $< 0.2$ detik tanpa *buffering*.
   * **Interactive Actions:** Tombol *Heart/Favorite* (untuk menandai klip pilihan klien) dan tombol *Download Single Clip*.
4. **Zero-Compression Batch Download:**
   * Tombol **"Download All Raw Clips (ZIP)"** yang memanggil layanan *Go ZIP Streaming Worker* untuk mengalirkan seluruh file asli dari Cloudflare R2 langsung ke browser klien.
5. **24-Hour SLA & Auto-Expiry:**
   * Galeri aktif selama 30 hari secara default (dengan aturan *lifecycle* otomatis di Cloudflare untuk menghapus file pada hari ke-31 guna menghemat biaya penyimpanan).

### B. WCC Field & Management Tools
1. **Smart Rundown & Shot-List Sync:**
   * WCC menginput jadwal acara. Sistem memberikan pengingat getar halus 10 menit sebelum momen penting dan otomatis mengelompokkan video yang diunggah berdasarkan *timestamp* pengambilan gambar.
2. **Background Multipart Upload:**
   * Mengunggah klip video langsung dari HP WCC ke Cloudflare R2 menggunakan *Presigned URLs* dan *Multipart Upload* (potongan 5 MB) agar tahan terhadap koneksi Wi-Fi/seluler yang tidak stabil di *venue*.
3. **Vendor Auto-Credit Generator:**
   * Menyimpan daftar akun Instagram/TikTok vendor per proyek (MUA, Venue, Attire, WO, Decor) dan otomatis menghasilkan *caption* siap salin pada tab *Ready-to-Post*.

---

## 4. Database Schema (PostgreSQL / Supabase)

```sql
-- 1. Users (WCC Accounts)
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    brand_name VARCHAR(255) NOT NULL,
    brand_logo_url TEXT,
    subscription_tier VARCHAR(50) DEFAULT 'pay_per_event', -- 'free', 'pay_per_event', 'pro'
    credits_remaining INT DEFAULT 2,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Wedding Projects
CREATE TABLE projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    couple_names VARCHAR(255) NOT NULL,
    event_date DATE NOT NULL,
    slug VARCHAR(255) UNIQUE NOT NULL, -- e.g., 'andi-sinta-wedding'
    client_pin VARCHAR(10) NOT NULL,
    guest_mode_enabled BOOLEAN DEFAULT TRUE,
    sla_deadline TIMESTAMPTZ, -- 24 hours after event end
    expires_at TIMESTAMPTZ NOT NULL, -- Default: created_at + 30 days
    total_size_bytes BIGINT DEFAULT 0,
    status VARCHAR(50) DEFAULT 'active', -- 'draft', 'uploading', 'delivered', 'expired'
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Rundown / Categories
CREATE TABLE rundowns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID REFERENCES projects(id) ON DELETE CASCADE,
    title VARCHAR(100) NOT NULL, -- e.g., 'Morning Prep', 'Akad', 'Reception'
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    sort_order INT DEFAULT 0
);

-- 4. Video Clips (Raw & Edited)
CREATE TABLE media_clips (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID REFERENCES projects(id) ON DELETE CASCADE,
    rundown_id UUID REFERENCES rundowns(id) ON DELETE SET NULL,
    clip_type VARCHAR(20) NOT NULL, -- 'raw' or 'edited'
    file_name VARCHAR(255) NOT NULL,
    r2_object_key TEXT NOT NULL, -- Path in Cloudflare R2 for original download
    stream_video_id VARCHAR(255), -- Cloudflare Stream ID for HLS playback
    hls_playback_url TEXT,
    thumbnail_url TEXT,
    duration_seconds FLOAT,
    file_size_bytes BIGINT NOT NULL,
    recorded_at TIMESTAMPTZ,
    is_favorited BOOLEAN DEFAULT FALSE,
    caption_text TEXT, -- Used primarily for 'edited' clips
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. Wedding Vendors (For Auto-Credit)
CREATE TABLE project_vendors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID REFERENCES projects(id) ON DELETE CASCADE,
    role VARCHAR(100) NOT NULL, -- e.g., 'MUA', 'Decoration', 'Venue', 'Attire'
    vendor_name VARCHAR(255) NOT NULL,
    instagram_handle VARCHAR(100),
    tiktok_handle VARCHAR(100)
);
```

---

## 5. System Architecture & Data Flow

1. **Upload Flow (Direct-to-Cloud):**
   * Client App requests `POST /api/uploads/presigned-url` with file metadata (`fileName`, `fileSize`, `recordedAt`).
   * Backend matches `recordedAt` with `rundowns` table to assign `rundown_id` and returns a Cloudflare R2 Presigned URL.
   * Client App uploads video chunks directly to Cloudflare R2.
   * Upon completion, Client App calls `POST /api/uploads/complete`, triggering Backend to instruct Cloudflare Stream to ingest the R2 URL for HLS transcoding and saving the record to `media_clips`.

2. **Playback Flow (Zero-Buffering Vertical Feed):**
   * Client opens `/{slug}` and enters `client_pin`.
   * Next.js fetches the list of `media_clips` grouped by `clip_type` (`edited` vs `raw`) and `rundowns`.
   * Video player renders HLS streams (`hls_playback_url`) in a vertical snap-scroll container (`snap-y snap-mandatory`), preloading adjacent video manifests.

3. **Batch Download Flow (Golang On-the-Fly ZIP):**
   * Client clicks **"Download All Raw Clips"**.
   * Request hits Go Microservice: `GET /stream-zip?projectId={id}&token={jwt}`.
   * Go service queries all `r2_object_key` for the project, sets HTTP response headers (`Content-Type: application/zip`, `Content-Disposition: attachment; filename="Raw_Clips.zip"`), and streams each object sequentially from R2 into `zip.Writer` directly to `http.ResponseWriter` using minimal RAM (~32MB).

---

## 6. Agent Implementation Roadmap (Instructions for Antigravity)

When building this project step-by-step, follow this execution order:

1. **Phase 1: Project Initialization & Database Setup**
   * Initialize a monorepo or Next.js 14+ TypeScript project with Tailwind CSS and Lucide Icons.
   * Set up Supabase client and apply the PostgreSQL schema above.
2. **Phase 2: Cloudflare R2 & Stream Integration**
   * Create API routes for generating R2 Presigned Upload & Download URLs (`@aws-sdk/client-s3`).
   * Create webhook/callback handlers to update `hls_playback_url` when Cloudflare Stream finishes processing.
3. **Phase 3: Client Web Gallery UI (Mobile-First)**
   * Build the PIN authentication gate and Cover Screen.
   * Build the Dual-Tab layout (`Ready-to-Post` vs `Raw Moments`).
   * Implement the full-screen TikTok-style vertical swipe video player using `hls.js` with pre-fetching, favorite toggle, single download, and auto-caption copy.
4. **Phase 4: WCC Creator Dashboard**
   * Build the web dashboard for WCC to create projects, manage *rundowns*, add vendor handles, monitor the 24-hour SLA countdown, and bulk-upload clips via drag-and-drop.
5. **Phase 5: Golang On-the-Fly ZIP Worker**
   * Create a standalone Go service (`main.go`) using `aws-sdk-go-v2` and standard `archive/zip` to handle multi-gigabyte ZIP streaming downloads without temporary disk storage.