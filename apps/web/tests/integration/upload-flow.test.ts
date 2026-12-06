import crypto from "crypto";
import { describe, it, expect, beforeAll } from "vitest";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { POST as projectsPost } from "@/app/api/projects/route";
import { POST as rundownsPost } from "@/app/api/projects/[id]/rundowns/route";
import { POST as multipartInitPost } from "@/app/api/uploads/multipart/init/route";
import { POST as multipartCompletePost } from "@/app/api/uploads/multipart/complete/route";
import { GET as mediaStreamGet } from "@/app/api/media/[id]/stream/route";
import { POST as streamWebhookPost } from "@/app/api/webhooks/cloudflare-stream/route";
import { getPool } from "@/lib/db";

function extractCookieHeader(res: Response): string {
  return (res.headers.get("set-cookie") || "").split(";")[0];
}

describe("Multipart upload, MinIO storage, media proxy, and Cloudflare webhook integration", () => {
  beforeAll(async () => {
    await getPool().query("DELETE FROM users WHERE email LIKE 'int-up-%@vowsync.test'");
  });

  it("uploads multipart object to MinIO, auto-matches rundown, streams bytes, and handles webhook", async () => {
    const email = `int-up-${Date.now()}@vowsync.test`;
    const regRes = await registerPost(
      new Request("http://localhost:3000/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password: "password123",
          brandName: "Upload Studio",
          subscriptionTier: "pro",
        }),
      })
    );
    const cookie = extractCookieHeader(regRes);

    const pRes = await projectsPost(
      new Request("http://localhost:3000/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          coupleNames: "Dina & Fajar",
          eventDate: "2026-12-10",
          timezone: "Asia/Jakarta",
          slug: `dina-fajar-${Date.now()}`,
          clientPin: "9988",
        }),
      })
    );
    const { project } = (await pRes.json()) as { project: { id: string } };

    const rRes = await rundownsPost(
      new Request(`http://localhost:3000/api/projects/${project.id}/rundowns`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          title: "Akad Ceremony",
          startTime: "08:00",
          endTime: "10:00",
          sortOrder: 1,
        }),
      }),
      { params: Promise.resolve({ id: project.id }) }
    );
    const { rundown } = (await rRes.json()) as { rundown: { id: string } };

    const payloadBytes = Buffer.from("SYNTHETIC_MP4_PAYLOAD_FOR_MINIO_MULTIPART");
    // 08:30 WIB = 01:30 UTC
    const recordedAt = "2026-12-10T01:30:00.000Z";

    const initRes = await multipartInitPost(
      new Request("http://localhost:3000/api/uploads/multipart/init", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          projectId: project.id,
          fileName: "akad-vows.mp4",
          contentType: "video/mp4",
          fileSize: payloadBytes.length,
          clipType: "raw",
          recordedAt,
        }),
      })
    );
    expect(initRes.status).toBe(200);
    const initData = (await initRes.json()) as {
      uploadId: string;
      objectKey: string;
      matchedRundownId: string | null;
      parts: Array<{ partNumber: number; presignedUrl: string }>;
    };
    expect(initData.matchedRundownId).toBe(rundown.id);
    expect(initData.parts.length).toBe(1);

    const putRes = await fetch(initData.parts[0].presignedUrl, {
      method: "PUT",
      body: payloadBytes,
    });
    expect(putRes.ok).toBe(true);
    const etag = putRes.headers.get("etag")!;
    expect(etag).toBeTruthy();

    const completeRes = await multipartCompletePost(
      new Request("http://localhost:3000/api/uploads/multipart/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({
          projectId: project.id,
          uploadId: initData.uploadId,
          objectKey: initData.objectKey,
          parts: [{ partNumber: 1, etag }],
          fileName: "akad-vows.mp4",
          fileSize: payloadBytes.length,
          clipType: "raw",
          rundownId: initData.matchedRundownId,
          recordedAt,
        }),
      })
    );
    expect(completeRes.status).toBe(201);
    const { clip } = (await completeRes.json()) as {
      clip: { id: string; rundown_id: string; hls_playback_url: string };
    };
    expect(clip.rundown_id).toBe(rundown.id);
    expect(clip.hls_playback_url).toBe(`/api/media/${clip.id}/stream`);

    const streamRes = await mediaStreamGet(
      new Request(`http://localhost:3000/api/media/${clip.id}/stream`, {
        headers: { cookie },
      }),
      { params: Promise.resolve({ id: clip.id }) }
    );
    expect(streamRes.status).toBe(200);
    const streamedText = await streamRes.text();
    expect(streamedText).toBe(payloadBytes.toString());

    // Webhook verification
    process.env.CLOUDFLARE_STREAM_WEBHOOK_SECRET = "whsec_int_test";
    await getPool().query("UPDATE media_clips SET stream_video_id = $1 WHERE id = $2", [
      "cf-uid-int-1",
      clip.id,
    ]);
    const whBody = JSON.stringify({
      uid: "cf-uid-int-1",
      readyToStream: true,
      playback: { hls: "https://videodelivery.net/cf-uid-int-1/manifest/video.m3u8" },
      duration: 12.5,
    });
    const ts = "1733500000";
    const sig = crypto.createHmac("sha256", "whsec_int_test").update(`${ts}.${whBody}`).digest("hex");

    const whRes = await streamWebhookPost(
      new Request("http://localhost:3000/api/webhooks/cloudflare-stream", {
        method: "POST",
        headers: { "webhook-signature": `time=${ts},sig1=${sig}` },
        body: whBody,
      })
    );
    expect(whRes.status).toBe(200);
    const updatedRow = await getPool().query<{ hls_playback_url: string }>(
      "SELECT hls_playback_url FROM media_clips WHERE id = $1",
      [clip.id]
    );
    expect(updatedRow.rows[0].hls_playback_url).toContain("video.m3u8");
  });
});
