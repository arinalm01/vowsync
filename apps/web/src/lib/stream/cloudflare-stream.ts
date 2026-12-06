import crypto from "crypto";
import type { AppEnv } from "@/lib/config/env";
import type { StorageProvider } from "@/lib/storage/types";
import type { StreamIngestResult, StreamProvider } from "@/lib/stream/types";

export function verifyCloudflareWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string
): boolean {
  if (!signatureHeader || !secret) return false;

  const segments = signatureHeader.split(",").map((s) => s.trim());
  const timePart = segments.find((s) => s.startsWith("time="))?.slice(5);
  const sigPart = segments.find((s) => s.startsWith("sig1="))?.slice(5);
  if (!timePart || !sigPart) return false;

  const sourceString = `${timePart}.${rawBody}`;
  const expectedHex = crypto
    .createHmac("sha256", secret)
    .update(sourceString)
    .digest("hex");

  const actualBuf = Buffer.from(sigPart, "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (actualBuf.length === 0 || actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export class CloudflareStreamProvider implements StreamProvider {
  constructor(
    private readonly env: AppEnv,
    private readonly storage: StorageProvider
  ) {}

  async ingestClip(params: {
    clipId: string;
    objectKey: string;
    fileName: string;
  }): Promise<StreamIngestResult> {
    const sourceUrl = await this.storage.getSignedDownloadUrl({
      objectKey: params.objectKey,
      expiresInSeconds: 3600,
    });

    const endpoint = `https://api.cloudflare.com/client/v4/accounts/${this.env.cloudflareAccountId}/stream/copy`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.env.cloudflareStreamApiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        url: sourceUrl,
        meta: { name: params.fileName, clipId: params.clipId },
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Cloudflare Stream ingest failed (${res.status}): ${text}`);
    }

    const json = (await res.json()) as {
      result?: { uid?: string; playback?: { hls?: string }; thumbnail?: string };
    };

    return {
      streamVideoId: json.result?.uid || null,
      hlsPlaybackUrl: json.result?.playback?.hls || null,
      thumbnailUrl: json.result?.thumbnail || null,
      uploadStatus: "processing",
    };
  }
}
