import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  WCC_COOKIE_NAME,
  galleryCookieName,
  verifyWccSession,
  verifyGallerySession,
  type WccSessionPayload,
  type GallerySessionPayload,
} from "@/lib/auth/session";

function parseCookieHeader(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

async function readCookie(name: string, req?: Request): Promise<string | null> {
  if (req) {
    const fromHeader = parseCookieHeader(req.headers.get("cookie"), name);
    if (fromHeader) return fromHeader;
  }
  try {
    const cookieStore = await cookies();
    return cookieStore.get(name)?.value ?? null;
  } catch {
    return null;
  }
}

export async function getWccSession(req?: Request): Promise<WccSessionPayload | null> {
  const bearer = req?.headers.get("authorization");
  const token =
    bearer && bearer.startsWith("Bearer ")
      ? bearer.slice(7).trim()
      : await readCookie(WCC_COOKIE_NAME, req);
  if (!token) return null;
  try {
    return await verifyWccSession(token);
  } catch {
    return null;
  }
}

export async function requireWccSession(req?: Request): Promise<
  { session: WccSessionPayload; error?: never } | { session?: never; error: NextResponse }
> {
  const session = await getWccSession(req);
  if (!session) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  return { session };
}

export async function getGallerySession(
  slug: string,
  req?: Request
): Promise<GallerySessionPayload | null> {
  const token = await readCookie(galleryCookieName(slug), req);
  if (!token) return null;
  try {
    const parsed = await verifyGallerySession(token);
    if (parsed.slug !== slug) return null;
    return parsed;
  } catch {
    return null;
  }
}
