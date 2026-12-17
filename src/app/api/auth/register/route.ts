import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { hashPassword, makeSessionToken, publicUser, sessionCookieOptions, USER_COOKIE } from "@/lib/auth";
import { createUser, getSignupBonusPoints } from "@/lib/store";

function validateUsername(username: string): string | null {
  if (username.length < 2 || username.length > 20) return "用户名长度需在 2~20 个字符之间";
  if (!/^[\u4e00-\u9fa5a-zA-Z0-9_]+$/.test(username)) return "用户名只能包含中文、字母、数字和下划线";
  return null;
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({} as { username?: string; password?: string }));
  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!username) return NextResponse.json({ error: "请输入用户名" }, { status: 400 });
  const usernameErr = validateUsername(username);
  if (usernameErr) return NextResponse.json({ error: usernameErr }, { status: 400 });
  if (password.length < 6) return NextResponse.json({ error: "密码至少 6 位" }, { status: 400 });

  const bonus = await getSignupBonusPoints();
  let user;
  try {
    user = await createUser(username, hashPassword(password), bonus);
  } catch (e) {
    if (e && typeof e === "object" && "code" in e && e.code === "ER_DUP_ENTRY") {
      return NextResponse.json({ error: "用户名已被注册" }, { status: 409 });
    }
    throw e;
  }

  const store = await cookies();
  store.set(USER_COOKIE, makeSessionToken(user.id), sessionCookieOptions());
  return NextResponse.json({ user: publicUser(user), bonus });
}
