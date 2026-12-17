import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { getSignupBonusPoints, setSetting } from "@/lib/store";

/** 站点设置：当前只有「新用户注册赠送点数」 */
export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "未登录" }, { status: 401 });
  return NextResponse.json({ signupBonusPoints: await getSignupBonusPoints() });
}

export async function POST(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "未登录" }, { status: 401 });
  const body = await req.json().catch(() => ({} as { signupBonusPoints?: number }));
  const bonus = Math.round(Number(body.signupBonusPoints));
  if (!Number.isFinite(bonus) || bonus < 0 || bonus > 10000) {
    return NextResponse.json({ error: "赠送点数需在 0~10000 之间" }, { status: 400 });
  }
  await setSetting("signup_bonus_points", String(bonus));
  return NextResponse.json({ signupBonusPoints: bonus });
}
