import { NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { getEnv } from "@/lib/config/env";
import { verifyCloudflareWebhookSignature } from "@/lib/stream/cloudflare-stream";

export async function POST(req: Request) {
  const rawBody = await req.text();
  const sigHeader = req.headers.get("webhook-signature");
  const secret = getEnv().cloudflareStreamWebhookSecret;

  if (!verifyCloudflareWebhookSignature(rawBody, sigHeader, secret)) {
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
  }

  const payload = JSON.parse(rawBody) as {
    uid?: string;
    readyToStream?: boolean;
    playback?: { hls?: string };
    thumbnail?: string;
    duration?: number;
    status?: { state?: string };
  };

  if (!payload.uid) {
    return NextResponse.json({ error: "Missing uid" }, { status: 400 });
  }

  const uploadStatus =
    payload.readyToStream === true
      ? "ready"
      : payload.status?.state === "error"
      ? "failed"
      : "processing";

  await getPool().query(
    `UPDATE media_clips
     SET hls_playback_url = COALESCE($1, hls_playback_url),
         thumbnail_url = COALESCE($2, thumbnail_url),
         duration_seconds = COALESCE($3, duration_seconds),
         upload_status = $4
     WHERE stream_video_id = $5`,
    [
      payload.playback?.hls || null,
      payload.thumbnail || null,
      payload.duration ?? null,
      uploadStatus,
      payload.uid,
    ]
  );

  return NextResponse.json({ ok: true });
}
