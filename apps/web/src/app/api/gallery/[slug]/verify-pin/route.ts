import { NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { verifySecret } from "@/lib/auth/crypto";
import { galleryCookieName, signGallerySession } from "@/lib/auth/session";

export async function POST(req: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const body = (await req.json()) as { pin?: string };
  const pin = body.pin?.trim() || "";

  if (!pin) {
    return NextResponse.json({ error: "PIN is required" }, { status: 400 });
  }

  const resDb = await getPool().query<{
    id: string;
    slug: string;
    client_pin_hash: string;
    expires_at: string;
    status: string;
  }>("SELECT id, slug, client_pin_hash, expires_at, status FROM projects WHERE slug = $1", [slug]);

  const project = resDb.rows[0];
  if (!project) {
    return NextResponse.json({ error: "Gallery not found" }, { status: 404 });
  }
  if (project.status === "expired" || new Date(project.expires_at).getTime() <= Date.now()) {
    return NextResponse.json({ error: "Gallery expired" }, { status: 410 });
  }

  const valid = await verifySecret(pin, project.client_pin_hash);
  if (!valid) {
    return NextResponse.json({ error: "Invalid PIN" }, { status: 401 });
  }

  const token = await signGallerySession({
    projectId: project.id,
    slug: project.slug,
    pinVerified: true,
  });

  const res = NextResponse.json({ verified: true, projectId: project.id });
  res.cookies.set(galleryCookieName(slug), token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24,
  });
  return res;
}
