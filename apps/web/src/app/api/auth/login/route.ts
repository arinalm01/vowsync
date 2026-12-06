import { NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { verifySecret } from "@/lib/auth/crypto";
import { WCC_COOKIE_NAME, signWccSession } from "@/lib/auth/session";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { email?: string; password?: string };
    const email = body.email?.trim().toLowerCase();
    const password = body.password || "";

    if (!email || !password) {
      return NextResponse.json({ error: "Email and password are required" }, { status: 400 });
    }

    const resDb = await getPool().query<{
      id: string;
      email: string;
      password_hash: string | null;
      brand_name: string;
      subscription_tier: string;
      credits_remaining: number;
    }>(
      `SELECT id, email, password_hash, brand_name, subscription_tier, credits_remaining
       FROM users WHERE email = $1`,
      [email]
    );

    const user = resDb.rows[0];
    if (!user || !user.password_hash || !(await verifySecret(password, user.password_hash))) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    const token = await signWccSession({ userId: user.id, email: user.email });
    const res = NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        brand_name: user.brand_name,
        subscription_tier: user.subscription_tier,
        credits_remaining: user.credits_remaining,
      },
    });
    res.cookies.set(WCC_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Login failed" },
      { status: 500 }
    );
  }
}
