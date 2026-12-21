import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { getTool } from "@/lib/pricing";
import { getJob, getXianyuKeyword, isJobUnlocked, removeJobUnlock, spendPoints, unlockJob } from "@/lib/store";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const job = await getJob(id);
  if (!job || job.userId !== user.id) return NextResponse.json({ error: "任务不存在" }, { status: 404 });
  const tool = getTool(job.tool);
  if (!tool?.previewFree) return NextResponse.json({ error: "该任务无需解锁" }, { status: 400 });
  if (job.status !== "done") return NextResponse.json({ error: "处理完成后再解锁" }, { status: 400 });
  const cost = tool.unlockCost ?? 0;

  // 先占解锁位再扣点：主键唯一性天然防并发重复扣点；占位成功但余额不足则回滚占位
  const inserted = await unlockJob(user.id, job.id);
  if (!inserted) {
    return NextResponse.json({ unlocked: true, alreadyUnlocked: true, pointsLeft: user.points });
  }
  const balance = cost > 0 ? await spendPoints(user.id, cost, "unlock", job.id) : user.points;
  if (balance === null) {
    await removeJobUnlock(job.id);
    const keyword = await getXianyuKeyword();
    const tail = keyword ? `；也可回闲鱼搜索「${keyword}」拍卡密` : "";
    return NextResponse.json(
      { error: `点数不足（解锁需 ${cost} 点，请充值或兑换卡密${tail}）` },
      { status: 400 }
    );
  }
  return NextResponse.json({ unlocked: true, pointsLeft: balance });
}
