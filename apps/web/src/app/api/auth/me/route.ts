import { NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { requireWccSession } from "@/lib/auth/server";

export async function GET() {
  const auth = await requireWccSession();
  if (auth.error) return auth.error;

  const resDb = await getPool().query<{
    id: string;
    email: string;
    brand_name: string;
    brand_logo_url: string | null;
    subscription_tier: string;
    credits_remaining: number;
  }>(
    `SELECT id, email, brand_name, brand_logo_url, subscription_tier, credits_remaining
     FROM users WHERE id = $1`,
    [auth.session.userId]
  );

  if (resDb.rows.length === 0) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  return NextResponse.json({ user: resDb.rows[0] });
}
