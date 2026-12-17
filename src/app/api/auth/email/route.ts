import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { clientIp, makeSessionToken, NO_PASSWORD_SENTINEL, publicUser, sessionCookieOptions, USER_COOKIE } from "@/lib/auth";
import { isValidEmail, normalizeEmail } from "@/lib/email";
import {
  countRecentSignupsByIp,
  createUser,
  findUserByUsername,
  getSignupBonusPoints,
  getTaskBonusPoints,
  recordEmailVerifyFail,
  verifyEmailCode,
} from "@/lib/store";

/** 注册来源归因：与卡密渠道一样用于后台「渠道引流效果」统计 */
function sanitizeChannel(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  return /^[\w-]{1,32}$/.test(v) ? v : undefined;
}

/**
 * 邮箱验证码登录/注册一体：验证通过后，邮箱已注册则直接登录，
 * 未注册则自动创建账号（邮箱即账号，展示名脱敏）并赠送注册点数。
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({} as { email?: string; code?: string; ref?: string }));
  const email = normalizeEmail(typeof body.email === "string" ? body.email : "");
  const code = typeof body.code === "string" ? body.code.trim() : "";
  if (!isValidEmail(email)) {
    return NextResponse.json({ error: "请输入正确的邮箱地址" }, { status: 400 });
  }
  if (!/^\d{6}$/.test(code)) {
    return NextResponse.json({ error: "请输入 6 位验证码" }, { status: 400 });
  }

  const result = await verifyEmailCode(email, code);
  if (result === "locked") {
    return NextResponse.json({ error: "验证码错误次数过多，请重新获取" }, { status: 429 });
  }
  if (result !== "ok") {
    await recordEmailVerifyFail(email, code);
    return NextResponse.json({ error: "验证码错误或已过期" }, { status: 401 });
  }

  const ip = clientIp(req);
  let user = await findUserByUsername(email);
  let created = false;
  let bonus = 0;
  if (!user) {
    created = true;
    bonus = await getSignupBonusPoints();
    // 同 IP 24 小时内注册赠送超限（批量小号）则本次注册不送点，账号本身正常
    if (ip && bonus > 0) {
      const recent = await countRecentSignupsByIp(ip, 24 * 3600 * 1000);
      if (recent >= 3) bonus = 0;
    }
    // 邮箱即账号，默认无密码（可在「账号设置」里设置后用密码登录）
    user = await createUser(email, NO_PASSWORD_SENTINEL, bonus, "user", {
      channel: sanitizeChannel(body.ref),
      signupIp: ip || undefined,
    });
  }
  if (user.status !== "active") {
    return NextResponse.json({ error: "账号已被禁用" }, { status: 403 });
  }

  const store = await cookies();
  store.set(USER_COOKIE, makeSessionToken(user.id), sessionCookieOptions());
  return NextResponse.json({ user: publicUser(user), created, bonus, taskBonus: await getTaskBonusPoints() });
}
