import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { FREE_SITE_MODE, getTool } from "@/lib/pricing";
import { getJob, unlockJob } from "@/lib/store";
import { channelFromRequest, trackEvent, visitorIdFromRequest } from "@/lib/analytics";
import { quoteTool } from "@/lib/quote";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const job = await getJob(id);
  if (!job || job.userId !== user.id) return NextResponse.json({ error: "任务不存在" }, { status: 404 });
  const tool = getTool(job.tool);
  if (!tool?.previewFree) return NextResponse.json({ error: "该任务无需解锁" }, { status: 400 });
  if (job.status !== "done") return NextResponse.json({ error: "处理完成后再解锁" }, { status: 400 });
  const listCost = quoteTool(tool, {
    fileCount: Math.max(1, job.files.length),
    totalBytes: job.files.reduce((sum, f) => sum + f.size, 0),
    params: job.params,
  }).unlockCost ?? 0;
  const cost = FREE_SITE_MODE ? 0 : listCost;

  const result = await unlockJob(user.id, job.id, cost);
  if (result === "expired") return NextResponse.json({ error: "文件已删除或过期" }, { status: 410 });
  if (result === null) {
    return NextResponse.json({ error: FREE_SITE_MODE ? "暂时无法获取完整结果，请稍后重试" : "点数不足" }, { status: 400 });
  }
  if (!result.alreadyUnlocked) {
    await trackEvent({
      event: "unlock_success",
      visitorId: visitorIdFromRequest(req) ?? job.visitorId,
      userId: user.id,
      tool: job.tool,
      path: `/tools/${job.tool}`,
      channel: channelFromRequest(req),
      meta: { cost, listCost },
    });
  }
  return NextResponse.json(result);
}
