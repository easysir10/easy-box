import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { getJob } from "@/lib/store";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const job = await getJob(id);
  if (!job || job.userId !== user.id) return NextResponse.json({ error: "任务不存在" }, { status: 404 });
  return NextResponse.json({
    id: job.id,
    status: job.status,
    error: job.error,
    cost: job.cost,
    outputs: job.outputs,
    createdAt: job.createdAt,
    finishedAt: job.finishedAt,
    expired: job.status === "done" && job.outputs.length === 0,
  });
}
