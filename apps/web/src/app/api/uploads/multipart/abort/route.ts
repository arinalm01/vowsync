import { NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { requireWccSession } from "@/lib/auth/server";
import { createStorageProvider } from "@/lib/storage/s3-provider";

export async function POST(req: Request) {
  const auth = await requireWccSession(req);
  if (auth.error) return auth.error;

  const body = (await req.json()) as {
    projectId?: string;
    uploadId?: string;
    objectKey?: string;
  };
  if (!body.projectId || !body.uploadId || !body.objectKey) {
    return NextResponse.json({ error: "projectId, uploadId, and objectKey required" }, { status: 400 });
  }

  const owned = await getPool().query("SELECT id FROM projects WHERE id = $1 AND user_id = $2", [
    body.projectId,
    auth.session.userId,
  ]);
  if (owned.rows.length === 0) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  await createStorageProvider().abortMultipart({
    objectKey: body.objectKey,
    uploadId: body.uploadId,
  });
  return NextResponse.json({ aborted: true });
}
