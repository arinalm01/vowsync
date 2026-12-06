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
    "SELECT id, project_id, role, vendor_name, instagram_handle, tiktok_handle FROM project_vendors WHERE project_id = $1",
    [id]
  );
  return NextResponse.json({ vendors: resDb.rows });
}

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireWccSession(req);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const body = (await req.json()) as {
    role?: string;
    vendorName?: string;
    instagramHandle?: string;
    tiktokHandle?: string;
  };

  const role = body.role?.trim();
  const vendorName = body.vendorName?.trim();
  if (!role || !vendorName) {
    return NextResponse.json({ error: "role and vendorName are required" }, { status: 400 });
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
    `INSERT INTO project_vendors (project_id, role, vendor_name, instagram_handle, tiktok_handle)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, project_id, role, vendor_name, instagram_handle, tiktok_handle`,
    [
      id,
      role,
      vendorName,
      body.instagramHandle?.trim() || null,
      body.tiktokHandle?.trim() || null,
    ]
  );
  return NextResponse.json({ vendor: inserted.rows[0] }, { status: 201 });
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireWccSession(req);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const url = new URL(req.url);
  const vendorId = url.searchParams.get("vendorId");
  if (!vendorId) {
    return NextResponse.json({ error: "vendorId query param is required" }, { status: 400 });
  }

  const resDb = await getPool().query(
    `DELETE FROM project_vendors v
     USING projects p
     WHERE v.id = $1 AND v.project_id = p.id AND p.id = $2 AND p.user_id = $3
     RETURNING v.id`,
    [vendorId, id, auth.session.userId]
  );
  if (resDb.rows.length === 0) {
    return NextResponse.json({ error: "Vendor not found" }, { status: 404 });
  }
  return NextResponse.json({ deletedId: vendorId });
}
