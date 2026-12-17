import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { makeSessionToken, publicUser, sessionCookieOptions, USER_COOKIE, verifyPassword } from "@/lib/auth";
import { findUserByUsername } from "@/lib/store";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({} as { username?: string; password?: string }));
  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!username || !password) return NextResponse.json({ error: "请输入用户名和密码" }, { status: 400 });

  const user = await findUserByUsername(username);
  if (!user || !verifyPassword(password, user.passwordHash)) {
    return NextResponse.json({ error: "用户名或密码错误" }, { status: 401 });
  }
  if (user.status !== "active") return NextResponse.json({ error: "账号已被禁用" }, { status: 403 });

  const store = await cookies();
  store.set(USER_COOKIE, makeSessionToken(user.id), sessionCookieOptions());
  return NextResponse.json({ user: publicUser(user) });
}
