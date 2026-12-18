import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { clientIp, makeSessionToken, publicUser, sessionCookieOptions, USER_COOKIE, verifyPassword } from "@/lib/auth";
import { findUserByUsername } from "@/lib/store";
import { rateLimit } from "@/lib/rateLimit";

/** 登录限流：同 IP 15 分钟 20 次、同用户名 15 分钟 10 次，防密码暴力破解 */
const LOGIN_IP_MAX = 20;
const LOGIN_USER_MAX = 10;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({} as { username?: string; password?: string }));
  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!username || !password) return NextResponse.json({ error: "请输入用户名和密码" }, { status: 400 });

  const ip = clientIp(req);
  const ipLimit = rateLimit(`login:ip:${ip}`, LOGIN_IP_MAX, LOGIN_WINDOW_MS);
  const userLimit = rateLimit(`login:user:${username}`, LOGIN_USER_MAX, LOGIN_WINDOW_MS);
  if (!ipLimit.ok || !userLimit.ok) {
    const retryAfter = Math.max(ipLimit.retryAfter, userLimit.retryAfter);
    return NextResponse.json({ error: "尝试次数过多，请稍后再试", retryAfter }, { status: 429 });
  }

  const user = await findUserByUsername(username);
  if (!user || !verifyPassword(password, user.passwordHash)) {
    return NextResponse.json({ error: "用户名或密码错误" }, { status: 401 });
  }
  if (user.status !== "active") return NextResponse.json({ error: "账号已被禁用" }, { status: 403 });

  const store = await cookies();
  store.set(USER_COOKIE, makeSessionToken(user.id), sessionCookieOptions());
  return NextResponse.json({ user: publicUser(user) });
}
