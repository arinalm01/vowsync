import { NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { getEnv } from "@/lib/config/env";
import { getGallerySession } from "@/lib/auth/server";
import { signDownloadJwt } from "@/lib/auth/session";

export async function POST(req: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const session = await getGallerySession(slug, req);
  if (!session?.pinVerified) {
    return NextResponse.json(
      { error: "PIN verification required for batch ZIP download" },
      { status: 403 }
    );
  }

  let scope: "raw" | "all" = "raw";
  try {
    const body = (await req.json()) as { scope?: string };
    if (body.scope === "all") scope = "all";
  } catch {
    // Default to 'raw' when body omitted
  }

  const resDb = await getPool().query<{
    id: string;
    slug: string;
    expires_at: string;
    status: string;
  }>("SELECT id, slug, expires_at, status FROM projects WHERE slug = $1", [slug]);

  const project = resDb.rows[0];
  if (!project) {
    return NextResponse.json({ error: "Gallery not found" }, { status: 404 });
  }
  if (project.status === "expired" || new Date(project.expires_at).getTime() <= Date.now()) {
    return NextResponse.json({ error: "Gallery expired" }, { status: 410 });
  }

  const token = await signDownloadJwt({
    projectId: project.id,
    slug: project.slug,
    scope,
  });

  const baseUrl = getEnv().zipWorkerUrl.replace(/\/+$/, "");
  const streamUrl = `${baseUrl}/stream-zip?projectId=${encodeURIComponent(
    project.id
  )}&token=${encodeURIComponent(token)}&scope=${scope}`;

  return NextResponse.json({ token, streamUrl, scope });
}
