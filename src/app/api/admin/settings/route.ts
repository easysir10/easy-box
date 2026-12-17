import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import {
  getFirstRechargeBonusPoints,
  getSignupBonusPoints,
  getTaskBonusPoints,
  getXianyuKeyword,
  setSetting,
} from "@/lib/store";

/** 站点设置：注册赠送 / 首任务奖励 / 首充奖励 / 闲鱼搜索词 */
export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "未登录" }, { status: 401 });
  return NextResponse.json({
    signupBonusPoints: await getSignupBonusPoints(),
    taskBonusPoints: await getTaskBonusPoints(),
    firstRechargeBonusPoints: await getFirstRechargeBonusPoints(),
    xianyuKeyword: await getXianyuKeyword(),
  });
}

function toBonus(v: unknown): number | null {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 && n <= 10000 ? n : null;
}

export async function POST(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "未登录" }, { status: 401 });
  const body = await req.json().catch(() => ({} as Record<string, unknown>));

  const signupBonus = toBonus(body.signupBonusPoints);
  const taskBonus = toBonus(body.taskBonusPoints);
  const firstBonus = toBonus(body.firstRechargeBonusPoints);
  if (signupBonus === null || taskBonus === null || firstBonus === null) {
    return NextResponse.json({ error: "赠送点数需在 0~10000 之间" }, { status: 400 });
  }
  const keyword = typeof body.xianyuKeyword === "string" ? body.xianyuKeyword.trim().slice(0, 32) : "";

  await setSetting("signup_bonus_points", String(signupBonus));
  await setSetting("task_bonus_points", String(taskBonus));
  await setSetting("first_recharge_bonus_points", String(firstBonus));
  await setSetting("xianyu_keyword", keyword);

  return NextResponse.json({
    signupBonusPoints: signupBonus,
    taskBonusPoints: taskBonus,
    firstRechargeBonusPoints: firstBonus,
    xianyuKeyword: keyword,
  });
}
