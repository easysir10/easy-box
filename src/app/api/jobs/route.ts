import fs from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { getTool, HEIC_UNSUPPORTED_TOOLS } from "@/lib/pricing";
import { createJob, creditPoints, getXianyuKeyword, listJobsByUser, spendPoints, updateJob } from "@/lib/store";
import { jobUploadDir, sanitizeName } from "@/lib/files";
import { enqueueJob } from "@/lib/queue";

export const maxDuration = 300;

export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const url = new URL(req.url);
  const tool = url.searchParams.get("tool") ?? undefined;
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 10, 1), 20);
  const jobs = await listJobsByUser(user.id, limit, tool || undefined);
  return NextResponse.json({
    jobs: jobs.map((j) => ({
      id: j.id,
      tool: j.tool,
      status: j.status,
      error: j.error,
      outputs: j.outputs,
      createdAt: j.createdAt,
      finishedAt: j.finishedAt,
      expired: j.status === "done" && j.outputs.length === 0,
    })),
  });
}

export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

  const form = await req.formData();
  const toolId = String(form.get("tool") ?? "");
  const tool = getTool(toolId);
  if (!tool || !tool.enabled) return NextResponse.json({ error: "工具不存在" }, { status: 404 });

  let params: Record<string, string | number> = {};
  try {
    const raw = JSON.parse(String(form.get("params") ?? "{}"));
    if (raw && typeof raw === "object") params = raw;
  } catch {
    return NextResponse.json({ error: "参数格式错误" }, { status: 400 });
  }

  const files = form.getAll("files").filter((f): f is File => f instanceof File);
  if (files.length === 0) return NextResponse.json({ error: "请选择文件" }, { status: 400 });
  if (files.length > tool.maxFiles) {
    return NextResponse.json({ error: `最多 ${tool.maxFiles} 个文件` }, { status: 400 });
  }
  const maxBytes = tool.maxSizeMB * 1024 * 1024;
  for (const f of files) {
    if (f.size <= 0) return NextResponse.json({ error: "存在空文件" }, { status: 400 });
    if (f.size > maxBytes) {
      return NextResponse.json({ error: `单个文件不能超过 ${tool.maxSizeMB}MB` }, { status: 400 });
    }
    if (HEIC_UNSUPPORTED_TOOLS.has(tool.id) && /\.(heic|heif)$/i.test(f.name)) {
      return NextResponse.json(
        { error: "暂不支持 iPhone HEIC/HEIF 格式，请先在手机上转换为 JPG 后再上传" },
        { status: 400 }
      );
    }
  }
  // 批量工具限制单次总大小，防止大批次把内存打满
  const maxTotalBytes = (tool.maxTotalMB ?? tool.maxSizeMB) * 1024 * 1024;
  const totalBytes = files.reduce((s, f) => s + f.size, 0);
  if (totalBytes > maxTotalBytes) {
    return NextResponse.json(
      { error: `单次提交总大小不能超过 ${tool.maxTotalMB ?? tool.maxSizeMB}MB` },
      { status: 400 }
    );
  }

  // 原子扣点：余额不足或并发扣减时返回 null
  const balance = await spendPoints(user.id, tool.cost, "spend");
  if (balance === null) {
    const keyword = await getXianyuKeyword();
    const tail = keyword ? `；点数用完也可回闲鱼搜索「${keyword}」拍卡密` : "";
    return NextResponse.json(
      { error: `点数不足（本工具每次扣 ${tool.cost} 点，请充值或兑换卡密${tail}）` },
      { status: 400 }
    );
  }

  let job;
  try {
    job = await createJob({
      id: crypto.randomUUID(),
      userId: user.id,
      tool: tool.id,
      params,
      cost: tool.cost,
      files: [],
    });

    const dir = jobUploadDir(job.id);
    fs.mkdirSync(dir, { recursive: true });
    const saved = [];
    for (let i = 0; i < files.length; i++) {
      const stored = `${i}_${sanitizeName(files[i]!.name)}`;
      const buf = Buffer.from(await files[i]!.arrayBuffer());
      fs.writeFileSync(path.join(dir, stored), buf);
      saved.push({ name: stored, size: files[i]!.size });
    }
    Object.assign(job, { files: saved });
    await updateJob(job.id, { files: saved });

    enqueueJob(job.id);
    return NextResponse.json({ jobId: job.id, pointsLeft: balance });
  } catch (e) {
    // 扣点已成功，之后任何一步失败都要退点，避免用户点数丢失
    console.error("submit job failed:", e);
    try {
      await creditPoints(user.id, tool.cost, "refund", job?.id);
    } catch (refundErr) {
      console.error("refund after failed submit:", refundErr);
    }
    return NextResponse.json({ error: "提交失败，本次扣点已退回，请重试" }, { status: 500 });
  }
}
