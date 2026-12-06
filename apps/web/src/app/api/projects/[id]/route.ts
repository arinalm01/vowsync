import { NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { requireWccSession } from "@/lib/auth/server";
import { isValidPin } from "@/lib/domain/project-rules";
import { hashSecret } from "@/lib/auth/crypto";

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireWccSession(req);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const pool = getPool();

  const projRes = await pool.query(
    `SELECT id, user_id, couple_names, event_date, timezone, slug,
            guest_mode_enabled, sla_deadline, expires_at, total_size_bytes,
            status, created_at
     FROM projects
     WHERE id = $1 AND user_id = $2`,
    [id, auth.session.userId]
  );

  if (projRes.rows.length === 0) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const [rundownsRes, vendorsRes, clipsRes] = await Promise.all([
    pool.query(
      "SELECT id, project_id, title, start_time, end_time, sort_order FROM rundowns WHERE project_id = $1 ORDER BY sort_order ASC",
      [id]
    ),
    pool.query(
      "SELECT id, project_id, role, vendor_name, instagram_handle, tiktok_handle FROM project_vendors WHERE project_id = $1",
      [id]
    ),
    pool.query(
      `SELECT id, project_id, rundown_id, clip_type, file_name, r2_object_key,
              hls_playback_url, thumbnail_url, duration_seconds, file_size_bytes,
              recorded_at, is_favorited, caption_text, upload_status, created_at
       FROM media_clips WHERE project_id = $1 ORDER BY created_at DESC`,
      [id]
    ),
  ]);

  return NextResponse.json({
    project: projRes.rows[0],
    rundowns: rundownsRes.rows,
    vendors: vendorsRes.rows,
    clips: clipsRes.rows,
  });
}

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireWccSession(req);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const body = (await req.json()) as {
    status?: string;
    guestModeEnabled?: boolean;
    clientPin?: string;
    slaDeadline?: string;
  };

  const updates: string[] = [];
  const values: unknown[] = [];

  if (body.status) {
    if (!["draft", "uploading", "delivered", "expired", "active"].includes(body.status)) {
      return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    }
    values.push(body.status);
    updates.push(`status = $${values.length}`);
  }
  if (typeof body.guestModeEnabled === "boolean") {
    values.push(body.guestModeEnabled);
    updates.push(`guest_mode_enabled = $${values.length}`);
  }
  if (body.clientPin) {
    if (!isValidPin(body.clientPin)) {
      return NextResponse.json({ error: "clientPin must be 4-6 digits" }, { status: 400 });
    }
    values.push(await hashSecret(body.clientPin.trim()));
    updates.push(`client_pin_hash = $${values.length}`);
  }
  if (body.slaDeadline) {
    values.push(new Date(body.slaDeadline).toISOString());
    updates.push(`sla_deadline = $${values.length}`);
  }

  if (updates.length === 0) {
    return NextResponse.json({ error: "No valid fields to update" }, { status: 400 });
  }

  values.push(id, auth.session.userId);
  const resDb = await getPool().query(
    `UPDATE projects SET ${updates.join(", ")}
     WHERE id = $${values.length - 1} AND user_id = $${values.length}
     RETURNING id, user_id, couple_names, event_date, timezone, slug,
               guest_mode_enabled, sla_deadline, expires_at, total_size_bytes,
               status, created_at`,
    values
  );

  if (resDb.rows.length === 0) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }
  return NextResponse.json({ project: resDb.rows[0] });
}
