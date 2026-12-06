import { SignJWT, jwtVerify } from "jose";
import { getEnv } from "@/lib/config/env";

export const WCC_COOKIE_NAME = "vowsync_wcc_session";

export function galleryCookieName(slug: string): string {
  return `vowsync_gallery_${slug.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
}

export interface WccSessionPayload {
  userId: string;
  email: string;
}

export interface GallerySessionPayload {
  projectId: string;
  slug: string;
  pinVerified: boolean;
}

export interface DownloadJwtPayload {
  projectId: string;
  slug: string;
  scope: "raw" | "all";
}

function encodeSecret(secret: string): Uint8Array {
  return new TextEncoder().encode(secret);
}

export async function signWccSession(
  payload: WccSessionPayload,
  secret = getEnv().authJwtSecret
): Promise<string> {
  return new SignJWT({ email: payload.email })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.userId)
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(encodeSecret(secret));
}

export async function verifyWccSession(
  token: string,
  secret = getEnv().authJwtSecret
): Promise<WccSessionPayload> {
  const { payload } = await jwtVerify(token, encodeSecret(secret));
  if (!payload.sub || typeof payload.email !== "string") {
    throw new Error("Invalid WCC session token");
  }
  return { userId: payload.sub, email: payload.email };
}

export async function signGallerySession(
  payload: GallerySessionPayload,
  secret = getEnv().authJwtSecret
): Promise<string> {
  return new SignJWT({
    projectId: payload.projectId,
    slug: payload.slug,
    pinVerified: payload.pinVerified,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.slug)
    .setIssuedAt()
    .setExpirationTime("24h")
    .sign(encodeSecret(secret));
}

export async function verifyGallerySession(
  token: string,
  secret = getEnv().authJwtSecret
): Promise<GallerySessionPayload> {
  const { payload } = await jwtVerify(token, encodeSecret(secret));
  if (
    typeof payload.projectId !== "string" ||
    typeof payload.slug !== "string" ||
    typeof payload.pinVerified !== "boolean"
  ) {
    throw new Error("Invalid gallery session token");
  }
  return {
    projectId: payload.projectId,
    slug: payload.slug,
    pinVerified: payload.pinVerified,
  };
}

export async function signDownloadJwt(
  payload: DownloadJwtPayload,
  secret = getEnv().zipJwtSecret
): Promise<string> {
  return new SignJWT({
    projectId: payload.projectId,
    scope: payload.scope,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.slug)
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(encodeSecret(secret));
}

export async function verifyDownloadJwt(
  token: string,
  secret = getEnv().zipJwtSecret
): Promise<DownloadJwtPayload> {
  const { payload } = await jwtVerify(token, encodeSecret(secret));
  if (
    !payload.sub ||
    typeof payload.projectId !== "string" ||
    (payload.scope !== "raw" && payload.scope !== "all")
  ) {
    throw new Error("Invalid download token");
  }
  return {
    projectId: payload.projectId,
    slug: payload.sub,
    scope: payload.scope,
  };
}
