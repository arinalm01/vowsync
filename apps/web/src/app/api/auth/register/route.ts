import { NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { hashSecret } from "@/lib/auth/crypto";
import { WCC_COOKIE_NAME, signWccSession } from "@/lib/auth/session";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      email?: string;
      password?: string;
      brandName?: string;
      subscriptionTier?: "free" | "pay_per_event" | "pro";
    };

    const email = body.email?.trim().toLowerCase();
    const password = body.password || "";
    const brandName = body.brandName?.trim();
    const tier = body.subscriptionTier || "pay_per_event";

    if (!email || !email.includes("@")) {
      return NextResponse.json({ error: "Valid email is required" }, { status: 400 });
    }
    if (password.length < 6) {
      return NextResponse.json({ error: "Password must be at least 6 characters" }, { status: 400 });
    }
    if (!brandName) {
      return NextResponse.json({ error: "Brand name is required" }, { status: 400 });
    }
    if (!["free", "pay_per_event", "pro"].includes(tier)) {
      return NextResponse.json({ error: "Invalid subscriptionTier" }, { status: 400 });
    }

    const passwordHash = await hashSecret(password);
    const credits = tier === "free" ? 1 : tier === "pro" ? 999 : 2;

    const pool = getPool();
    const existing = await pool.query("SELECT id FROM users WHERE email = $1", [email]);
    if (existing.rowCount && existing.rowCount > 0) {
      return NextResponse.json({ error: "Email already registered" }, { status: 409 });
    }

    const inserted = await pool.query<{
      id: string;
      email: string;
      brand_name: string;
      subscription_tier: string;
      credits_remaining: number;
    }>(
      `INSERT INTO users (email, password_hash, brand_name, subscription_tier, credits_remaining)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, email, brand_name, subscription_tier, credits_remaining`,
      [email, passwordHash, brandName, tier, credits]
    );

    const user = inserted.rows[0];
    const token = await signWccSession({ userId: user.id, email: user.email });
    const res = NextResponse.json({ user }, { status: 201 });
    res.cookies.set(WCC_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Registration failed" },
      { status: 500 }
    );
  }
}
