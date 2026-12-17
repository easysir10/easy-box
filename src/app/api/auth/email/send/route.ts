import { NextResponse } from "next/server";
import { clientIp } from "@/lib/auth";
import { checkEmailAllowed, generateEmailCode, getEmailProvider, isMockEmail, isValidEmail, normalizeEmail } from "@/lib/email";
import { checkEmailSendAllowed, saveEmailCode } from "@/lib/store";

/** 发送邮箱验证码（登录/注册通用）。mock 渠道时响应带 devCode，供开发与冒烟测试使用 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({} as { email?: string }));
  const email = normalizeEmail(typeof body.email === "string" ? body.email : "");
  if (!isValidEmail(email)) {
    return NextResponse.json({ error: "请输入正确的邮箱地址" }, { status: 400 });
  }
  const blocked = checkEmailAllowed(email);
  if (blocked) return NextResponse.json({ error: blocked }, { status: 400 });

  const ip = clientIp(req);
  const allowed = await checkEmailSendAllowed(email, ip);
  if (!allowed.ok) {
    return NextResponse.json(
      { error: allowed.error, retryAfter: allowed.retryAfter },
      { status: 429 }
    );
  }

  const code = generateEmailCode();
  await saveEmailCode(email, code, ip);
  try {
    await getEmailProvider().sendCode(email, code);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("email send failed:", msg);
    return NextResponse.json({ error: `邮件发送失败，请稍后再试（${msg}）` }, { status: 503 });
  }

  return NextResponse.json({
    ok: true,
    resendAfter: 60,
    ...(isMockEmail() ? { devCode: code } : {}),
  });
}
