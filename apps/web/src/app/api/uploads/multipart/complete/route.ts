import crypto from "crypto";
import { NextResponse } from "next/server";
import { withTransaction, getPool } from "@/lib/db";
import { requireWccSession } from "@/lib/auth/server";
import { createStorageProvider } from "@/lib/storage/s3-provider";
import { createStreamProvider } from "@/lib/stream";
import type { CompletedPartInput } from "@/lib/storage/types";

export async function POST(req: Request) {
  const auth = await requireWccSession(req);
  if (auth.error) return auth.error;

  try {
    const body = (await req.json()) as {
      projectId?: string;
      uploadId?: string;
      objectKey?: string;
      parts?: CompletedPartInput[];
      fileName?: string;
      fileSize?: number;
      clipType?: "raw" | "edited";
      rundownId?: string | null;
      recordedAt?: string | null;
      durationSeconds?: number | null;
      captionText?: string | null;
    };

    const projectId = body.projectId?.trim();
    const uploadId = body.uploadId?.trim();
    const objectKey = body.objectKey?.trim();
    const parts = body.parts || [];
    const fileSize = Number(body.fileSize || 0);
    const clipType = body.clipType === "edited" ? "edited" : "raw";

    if (!projectId || !uploadId || !objectKey || parts.length === 0 || fileSize <= 0) {
      return NextResponse.json({ error: "Missing multipart completion fields" }, { status: 400 });
    }

    const owned = await getPool().query(
      "SELECT id FROM projects WHERE id = $1 AND user_id = $2",
      [projectId, auth.session.userId]
    );
    if (owned.rows.length === 0) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const storage = createStorageProvider();
    await storage.completeMultipart({ objectKey, uploadId, parts });

    const clipId = crypto.randomUUID();
    const fileName = body.fileName?.trim() || "clip.mp4";
    const streamResult = await createStreamProvider().ingestClip({
      clipId,
      objectKey,
      fileName,
    });

    const clip = await withTransaction(async (client) => {
      const inserted = await client.query(
        `INSERT INTO media_clips (
          id, project_id, rundown_id, clip_type, file_name, r2_object_key,
          stream_video_id, hls_playback_url, thumbnail_url, duration_seconds,
          file_size_bytes, recorded_at, caption_text, upload_status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
        RETURNING *`,
        [
          clipId,
          projectId,
          body.rundownId || null,
          clipType,
          fileName,
          objectKey,
          streamResult.streamVideoId,
          streamResult.hlsPlaybackUrl,
          streamResult.thumbnailUrl,
          body.durationSeconds ?? null,
          fileSize,
          body.recordedAt ? new Date(body.recordedAt).toISOString() : null,
          body.captionText?.trim() || null,
          streamResult.uploadStatus,
        ]
      );

      await client.query(
        `UPDATE projects
         SET total_size_bytes = total_size_bytes + $1,
             status = CASE WHEN status = 'draft' THEN 'uploading' ELSE status END
         WHERE id = $2`,
        [fileSize, projectId]
      );

      return inserted.rows[0];
    });

    return NextResponse.json({ clip }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to complete multipart upload" },
      { status: 500 }
    );
  }
}
