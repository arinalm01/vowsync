import { NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { getGallerySession } from "@/lib/auth/server";

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string; clipId: string }> }
) {
  const { slug, clipId } = await context.params;
  const session = await getGallerySession(slug, req);
  if (!session?.pinVerified) {
    return NextResponse.json(
      { error: "PIN verification required to favorite clips" },
      { status: 403 }
    );
  }

  const updated = await getPool().query<{ id: string; is_favorited: boolean }>(
    `UPDATE media_clips mc
     SET is_favorited = NOT mc.is_favorited
     FROM projects p
     WHERE mc.id = $1 AND mc.project_id = p.id AND p.slug = $2
       AND p.status <> 'expired' AND p.expires_at > NOW()
     RETURNING mc.id, mc.is_favorited`,
    [clipId, slug]
  );

  if (updated.rows.length === 0) {
    return NextResponse.json({ error: "Clip not found or expired" }, { status: 404 });
  }
  return NextResponse.json(updated.rows[0]);
}
