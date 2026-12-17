import { NextResponse } from "next/server";
import { clientIp } from "@/lib/auth";
import { generateSmsCode, getSmsProvider, isMockSms } from "@/lib/sms";
import { checkSmsSendAllowed, saveSmsCode } from "@/lib/store";

/** 发送短信验证码（登录/注册通用）。mock 渠道时响应带 devCode，供开发与冒烟测试使用 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({} as { phone?: string }));
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  if (!/^1[3-9]\d{9}$/.test(phone)) {
    return NextResponse.json({ error: "请输入正确的手机号" }, { status: 400 });
  }

  const ip = clientIp(req);
  const allowed = await checkSmsSendAllowed(phone, ip);
  if (!allowed.ok) {
    return NextResponse.json(
      { error: allowed.error, retryAfter: allowed.retryAfter },
      { status: 429 }
    );
  }

  const code = generateSmsCode();
  await saveSmsCode(phone, code, ip);
  try {
    await getSmsProvider().sendCode(phone, code);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("sms send failed:", msg);
    return NextResponse.json({ error: `短信发送失败，请稍后再试（${msg}）` }, { status: 503 });
  }

  return NextResponse.json({
    ok: true,
    resendAfter: 60,
    ...(isMockSms() ? { devCode: code } : {}),
  });
}
