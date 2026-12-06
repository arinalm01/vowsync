import { NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { getGallerySession } from "@/lib/auth/server";
import { buildCaptionWithVendors, type VendorCredit } from "@/lib/domain/caption";

export async function GET(req: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const pool = getPool();

  const projRes = await pool.query<{
    id: string;
    guest_mode_enabled: boolean;
    expires_at: string;
    status: string;
  }>("SELECT id, guest_mode_enabled, expires_at, status FROM projects WHERE slug = $1", [slug]);

  const project = projRes.rows[0];
  if (!project) {
    return NextResponse.json({ error: "Gallery not found" }, { status: 404 });
  }
  if (project.status === "expired" || new Date(project.expires_at).getTime() <= Date.now()) {
    return NextResponse.json({ error: "Gallery expired" }, { status: 410 });
  }

  const session = await getGallerySession(slug, req);
  const pinVerified = Boolean(session?.pinVerified);
  if (!pinVerified && !project.guest_mode_enabled) {
    return NextResponse.json({ error: "PIN required" }, { status: 403 });
  }

  const [rundownsRes, vendorsRes, clipsRes] = await Promise.all([
    pool.query(
      "SELECT id, title, start_time::text, end_time::text, sort_order FROM rundowns WHERE project_id = $1 ORDER BY sort_order ASC",
      [project.id]
    ),
    pool.query<VendorCredit>(
      "SELECT role, vendor_name, instagram_handle, tiktok_handle FROM project_vendors WHERE project_id = $1",
      [project.id]
    ),
    pool.query<{
      id: string;
      rundown_id: string | null;
      clip_type: "raw" | "edited";
      file_name: string;
      hls_playback_url: string | null;
      thumbnail_url: string | null;
      duration_seconds: number | null;
      file_size_bytes: string;
      recorded_at: string | null;
      is_favorited: boolean;
      caption_text: string | null;
      upload_status: string;
      created_at: string;
    }>(
      `SELECT id, rundown_id, clip_type, file_name, hls_playback_url, thumbnail_url,
              duration_seconds, file_size_bytes, recorded_at, is_favorited,
              caption_text, upload_status, created_at
       FROM media_clips
       WHERE project_id = $1
       ORDER BY COALESCE(recorded_at, created_at) ASC`,
      [project.id]
    ),
  ]);

  const vendors = vendorsRes.rows;
  const clips = clipsRes.rows.map((c) => ({
    ...c,
    formatted_caption:
      c.clip_type === "edited"
        ? buildCaptionWithVendors(c.caption_text || "", vendors)
        : c.caption_text || "",
  }));

  return NextResponse.json({
    pinVerified,
    rundowns: rundownsRes.rows,
    vendors,
    clips,
  });
}
