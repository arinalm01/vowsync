import { NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { getGallerySession, getWccSession } from "@/lib/auth/server";
import { createStorageProvider } from "@/lib/storage/s3-provider";

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const resDb = await getPool().query<{
    r2_object_key: string;
    slug: string;
    user_id: string;
    guest_mode_enabled: boolean;
    expires_at: string;
    status: string;
  }>(
    `SELECT mc.r2_object_key, p.slug, p.user_id, p.guest_mode_enabled, p.expires_at, p.status
     FROM media_clips mc
     JOIN projects p ON p.id = mc.project_id
     WHERE mc.id = $1`,
    [id]
  );

  const row = resDb.rows[0];
  if (!row) {
    return NextResponse.json({ error: "Clip not found" }, { status: 404 });
  }

  if (row.status === "expired" || new Date(row.expires_at).getTime() <= Date.now()) {
    return NextResponse.json({ error: "Gallery expired" }, { status: 410 });
  }

  if (!row.guest_mode_enabled) {
    const gallerySession = await getGallerySession(row.slug, req);
    const wccSession = await getWccSession(req);
    const isOwner = wccSession?.userId === row.user_id;
    if (!gallerySession?.pinVerified && !isOwner) {
      return NextResponse.json({ error: "PIN required" }, { status: 403 });
    }
  }

  const rangeHeader = req.headers.get("range");
  const obj = await createStorageProvider().getObjectRange({
    objectKey: row.r2_object_key,
    rangeHeader,
  });

  const headers = new Headers();
  headers.set("Content-Type", obj.contentType);
  headers.set("Accept-Ranges", "bytes");
  if (obj.contentLength > 0) headers.set("Content-Length", String(obj.contentLength));
  if (obj.contentRange) headers.set("Content-Range", obj.contentRange);

  return new NextResponse(obj.body, { status: obj.status, headers });
}
