import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { getJob, getXianyuKeyword, queryLedgerBonus, spendPoints } from "@/lib/store";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const job = await getJob(id);
  if (!job || job.userId !== user.id) return NextResponse.json({ error: "任务不存在" }, { status: 404 });
  // 本单发放的首次任务奖励（点数来源提示，避免用户以为多扣/多送是 bug）
  const bonus = job.status === "done" ? await queryLedgerBonus(user.id, "task_bonus", job.id) : 0;
  return NextResponse.json({
    id: job.id,
    status: job.status,
    error: job.error,
    cost: job.cost,
    bonus,
    outputs: job.outputs,
    createdAt: job.createdAt,
    finishedAt: job.finishedAt,
    expired: job.status === "done" && job.outputs.length === 0,
  });
}
