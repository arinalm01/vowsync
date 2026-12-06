import crypto from "crypto";
import { NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { requireWccSession } from "@/lib/auth/server";
import { createStorageProvider } from "@/lib/storage/s3-provider";
import { matchRundownForTimestamp, type RundownWindow } from "@/lib/domain/rundown";

export async function POST(req: Request) {
  const auth = await requireWccSession(req);
  if (auth.error) return auth.error;

  try {
    const body = (await req.json()) as {
      projectId?: string;
      fileName?: string;
      contentType?: string;
      fileSize?: number;
      clipType?: "raw" | "edited";
      recordedAt?: string | null;
      rundownId?: string | null;
    };

    const projectId = body.projectId?.trim();
    const rawFileName = body.fileName?.trim() || "clip.mp4";
    const safeFileName = rawFileName.replace(/[^a-zA-Z0-9._-]/g, "_");
    const clipType = body.clipType === "edited" ? "edited" : "raw";
    const fileSize = Number(body.fileSize || 0);

    if (!projectId || fileSize <= 0) {
      return NextResponse.json(
        { error: "projectId and positive fileSize are required" },
        { status: 400 }
      );
    }

    const pool = getPool();
    const projRes = await pool.query<{ id: string; timezone: string }>(
      "SELECT id, timezone FROM projects WHERE id = $1 AND user_id = $2",
      [projectId, auth.session.userId]
    );
    const project = projRes.rows[0];
    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    let matchedRundownId: string | null = body.rundownId || null;
    if (!matchedRundownId && body.recordedAt) {
      const rundownsRes = await pool.query<RundownWindow>(
        "SELECT id, title, start_time::text, end_time::text, sort_order FROM rundowns WHERE project_id = $1 ORDER BY sort_order ASC",
        [projectId]
      );
      matchedRundownId = matchRundownForTimestamp(
        new Date(body.recordedAt),
        project.timezone,
        rundownsRes.rows
      );
    }

    const objectKey = `projects/${projectId}/${clipType}/${crypto.randomUUID()}-${safeFileName}`;
    const storage = createStorageProvider();
    const multipart = await storage.initMultipart({
      objectKey,
      contentType: body.contentType || "video/mp4",
      fileSizeBytes: fileSize,
    });

    return NextResponse.json({
      ...multipart,
      matchedRundownId,
      safeFileName,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to initialize upload" },
      { status: 500 }
    );
  }
}
