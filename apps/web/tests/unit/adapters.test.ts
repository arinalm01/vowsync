import crypto from "crypto";
import { describe, it, expect } from "vitest";
import { computePartCount } from "@/lib/storage/types";
import { verifyCloudflareWebhookSignature } from "@/lib/stream/cloudflare-stream";
import { LocalStreamProvider } from "@/lib/stream/local-stream";

describe("storage and stream adapters", () => {
  it("calculates 5MB multipart part counts correctly", () => {
    expect(computePartCount(1024)).toBe(1);
    expect(computePartCount(5 * 1024 * 1024)).toBe(1);
    expect(computePartCount(12 * 1024 * 1024)).toBe(3);
  });

  it("verifies Cloudflare Stream HMAC-SHA256 webhook signatures", () => {
    const secret = "whsec_test_12345";
    const body = JSON.stringify({ uid: "cf-uid-1", readyToStream: true });
    const ts = "1733500000";
    const sig1 = crypto.createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex");

    expect(verifyCloudflareWebhookSignature(body, `time=${ts},sig1=${sig1}`, secret)).toBe(true);
    expect(verifyCloudflareWebhookSignature(body, `time=${ts},sig1=deadbeef`, secret)).toBe(false);
    expect(verifyCloudflareWebhookSignature(body, null, secret)).toBe(false);
  });

  it("returns local stream URL immediately in local mode", async () => {
    const provider = new LocalStreamProvider();
    const res = await provider.ingestClip({
      clipId: "clip-123",
      objectKey: "projects/p1/raw/clip.mp4",
      fileName: "clip.mp4",
    });
    expect(res.uploadStatus).toBe("ready");
    expect(res.hlsPlaybackUrl).toBe("/api/media/clip-123/stream");
  });
});
