import { NextResponse } from "next/server";
import { WCC_COOKIE_NAME } from "@/lib/auth/session";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(WCC_COOKIE_NAME);
  return res;
}
