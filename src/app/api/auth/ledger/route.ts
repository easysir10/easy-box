import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { listLedger } from "@/lib/store";

/** 当前用户最近点数流水：让用户能看到每笔点数的来源（注册赠送/任务奖励/兑换/消费/退回） */
export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const entries = await listLedger(user.id, 30);
  return NextResponse.json({
    entries: entries.map((e) => ({
      delta: e.delta,
      balanceAfter: e.balanceAfter,
      reason: e.reason,
      createdAt: e.createdAt,
    })),
  });
}
