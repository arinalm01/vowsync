import { NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { getGallerySession } from "@/lib/auth/server";
import { createStorageProvider } from "@/lib/storage/s3-provider";

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string; clipId: string }> }
) {
  const { slug, clipId } = await context.params;
  const session = await getGallerySession(slug, req);
  if (!session?.pinVerified) {
    return NextResponse.json(
      { error: "PIN verification required to download original clips" },
      { status: 403 }
    );
  }

  const resDb = await getPool().query<{
    r2_object_key: string;
    file_name: string;
    expires_at: string;
    status: string;
  }>(
    `SELECT mc.r2_object_key, mc.file_name, p.expires_at, p.status
     FROM media_clips mc
     JOIN projects p ON p.id = mc.project_id
     WHERE mc.id = $1 AND p.slug = $2`,
    [clipId, slug]
  );

  const row = resDb.rows[0];
  if (!row) {
    return NextResponse.json({ error: "Clip not found" }, { status: 404 });
  }
  if (row.status === "expired" || new Date(row.expires_at).getTime() <= Date.now()) {
    return NextResponse.json({ error: "Gallery expired" }, { status: 410 });
  }

  const downloadUrl = await createStorageProvider().getSignedDownloadUrl({
    objectKey: row.r2_object_key,
    downloadFileName: row.file_name,
    expiresInSeconds: 900,
  });

  return NextResponse.json({ downloadUrl, fileName: row.file_name });
}
