import { NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { getGallerySession } from "@/lib/auth/server";

export async function GET(req: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const resDb = await getPool().query<{
    id: string;
    couple_names: string;
    event_date: string;
    timezone: string;
    slug: string;
    guest_mode_enabled: boolean;
    sla_deadline: string;
    expires_at: string;
    total_size_bytes: string;
    status: string;
    brand_name: string;
    brand_logo_url: string | null;
  }>(
    `SELECT p.id, p.couple_names, p.event_date, p.timezone, p.slug,
            p.guest_mode_enabled, p.sla_deadline, p.expires_at,
            p.total_size_bytes, p.status, u.brand_name, u.brand_logo_url
     FROM projects p
     JOIN users u ON u.id = p.user_id
     WHERE p.slug = $1`,
    [slug]
  );

  const project = resDb.rows[0];
  if (!project) {
    return NextResponse.json({ error: "Gallery not found" }, { status: 404 });
  }

  const isExpired =
    project.status === "expired" || new Date(project.expires_at).getTime() <= Date.now();
  if (isExpired) {
    return NextResponse.json({ error: "Gallery expired", expired: true }, { status: 410 });
  }

  const session = await getGallerySession(slug, req);
  return NextResponse.json({
    project,
    hasPinSession: Boolean(session?.pinVerified),
  });
}
