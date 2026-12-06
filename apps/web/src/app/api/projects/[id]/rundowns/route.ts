import { NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { requireWccSession } from "@/lib/auth/server";

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireWccSession(req);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const pool = getPool();
  const owned = await pool.query("SELECT id FROM projects WHERE id = $1 AND user_id = $2", [
    id,
    auth.session.userId,
  ]);
  if (owned.rows.length === 0) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const resDb = await pool.query(
    "SELECT id, project_id, title, start_time, end_time, sort_order FROM rundowns WHERE project_id = $1 ORDER BY sort_order ASC",
    [id]
  );
  return NextResponse.json({ rundowns: resDb.rows });
}

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireWccSession(req);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const body = (await req.json()) as {
    title?: string;
    startTime?: string;
    endTime?: string;
    sortOrder?: number;
  };

  const title = body.title?.trim();
  const startTime = body.startTime?.trim();
  const endTime = body.endTime?.trim();
  const sortOrder = body.sortOrder ?? 0;

  if (!title || !startTime || !endTime) {
    return NextResponse.json(
      { error: "title, startTime, and endTime are required" },
      { status: 400 }
    );
  }

  const pool = getPool();
  const owned = await pool.query("SELECT id FROM projects WHERE id = $1 AND user_id = $2", [
    id,
    auth.session.userId,
  ]);
  if (owned.rows.length === 0) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const inserted = await pool.query(
    `INSERT INTO rundowns (project_id, title, start_time, end_time, sort_order)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, project_id, title, start_time, end_time, sort_order`,
    [id, title, startTime, endTime, sortOrder]
  );
  return NextResponse.json({ rundown: inserted.rows[0] }, { status: 201 });
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireWccSession(req);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const url = new URL(req.url);
  const rundownId = url.searchParams.get("rundownId");
  if (!rundownId) {
    return NextResponse.json({ error: "rundownId query param is required" }, { status: 400 });
  }

  const resDb = await getPool().query(
    `DELETE FROM rundowns r
     USING projects p
     WHERE r.id = $1 AND r.project_id = p.id AND p.id = $2 AND p.user_id = $3
     RETURNING r.id`,
    [rundownId, id, auth.session.userId]
  );
  if (resDb.rows.length === 0) {
    return NextResponse.json({ error: "Rundown not found" }, { status: 404 });
  }
  return NextResponse.json({ deletedId: rundownId });
}
