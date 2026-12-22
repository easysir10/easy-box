import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { FREE_SITE_MODE, getTool } from "@/lib/pricing";
import { getJob, isJobUnlocked, queryLedgerBonus } from "@/lib/store";
import { deleteJobFiles } from "@/lib/cleanup";
import { listLockedFiles } from "@/lib/files";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const job = await getJob((await params).id);
  if (!job || job.userId !== user.id) return NextResponse.json({ error: "任务不存在" }, { status: 404 });
  if (!(await deleteJobFiles(job.id, user.id))) {
    return NextResponse.json({ error: "请等待任务结束后再删除" }, { status: 409 });
  }
  return NextResponse.json({ ok: true });
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const job = await getJob(id);
  if (!job || job.userId !== user.id) return NextResponse.json({ error: "任务不存在" }, { status: 404 });
  // 本单发放的首次任务奖励（点数来源提示，避免用户以为多扣/多送是 bug）
  const bonus = job.status === "done" ? await queryLedgerBonus(user.id, "task_bonus", job.id) : 0;
  const def = getTool(job.tool);
  const preview = job.status === "done" && def?.previewFree;
  const unlocked = preview ? await isJobUnlocked(job.id) : undefined;
  return NextResponse.json({
    id: job.id,
    tool: job.tool,
    retry: job.status === "failed" && job.files.length ? { files: job.files, params: job.params } : undefined,
    status: job.status,
    error: job.error,
    cost: job.cost,
    billing: job.billing,
    bonus,
    outputs: job.outputs,
    createdAt: job.createdAt,
    finishedAt: job.finishedAt,
    expired: job.status === "done" && job.outputs.length === 0,
    previewFree: def?.previewFree || undefined,
    unlockCost: def?.previewFree ? (FREE_SITE_MODE ? 0 : def.unlockCost) : undefined,
    unlocked,
    lockedOutputs: preview ? listLockedFiles(job.id) : undefined,
  });
}
