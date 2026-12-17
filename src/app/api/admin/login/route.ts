import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, adminPassword, adminToken } from "@/lib/auth";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({} as { password?: string }));
  if (typeof body.password !== "string" || body.password !== adminPassword()) {
    return NextResponse.json({ error: "密码错误" }, { status: 401 });
  }
  const store = await cookies();
  store.set(ADMIN_COOKIE, adminToken(), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return NextResponse.json({ ok: true });
}
