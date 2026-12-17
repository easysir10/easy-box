import { NextResponse } from "next/server";
import { currentUser, hashPassword, hasPasswordHash, publicUser, verifyPassword } from "@/lib/auth";
import { findUserById, setUserPassword } from "@/lib/store";

/**
 * 账号设置：设置/修改当前登录账号的密码。
 * 未设置过密码（验证码注册的账号）：直接设置新密码；
 * 已设置过密码：需提供旧密码，防止会话被劫持后改密夺号。
 */
export async function POST(req: Request) {
  const session = await currentUser();
  if (!session) return NextResponse.json({ error: "请先登录" }, { status: 401 });

  const body = await req.json().catch(() => ({} as { oldPassword?: string; password?: string }));
  const oldPassword = typeof body.oldPassword === "string" ? body.oldPassword : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (password.length < 6 || password.length > 64) {
    return NextResponse.json({ error: "密码长度需在 6~64 位之间" }, { status: 400 });
  }

  const fresh = await findUserById(session.id);
  if (!fresh || fresh.status !== "active") return NextResponse.json({ error: "账号不存在或已禁用" }, { status: 403 });

  if (hasPasswordHash(fresh.passwordHash)) {
    if (!oldPassword) return NextResponse.json({ error: "请输入旧密码" }, { status: 400 });
    if (!verifyPassword(oldPassword, fresh.passwordHash)) {
      return NextResponse.json({ error: "旧密码错误" }, { status: 403 });
    }
  }

  await setUserPassword(fresh.id, hashPassword(password));
  return NextResponse.json({ ok: true, user: publicUser((await findUserById(fresh.id)) ?? fresh) });
}
