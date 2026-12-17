import fs from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { currentCard } from "@/lib/auth";
import { getTool } from "@/lib/pricing";
import { createJob, getCard, spendPoints } from "@/lib/store";
import { jobUploadDir, sanitizeName } from "@/lib/files";
import { enqueueJob } from "@/lib/queue";

export const maxDuration = 300;

export async function POST(req: Request) {
  const card = await currentCard();
  if (!card) return NextResponse.json({ error: "请先激活卡密" }, { status: 401 });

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
  }

  const fresh = getCard(card.id);
  if (!fresh || fresh.disabled) return NextResponse.json({ error: "卡密不可用" }, { status: 403 });
  if (fresh.points < tool.cost) {
    return NextResponse.json({ error: `点数不足（本工具每次扣 ${tool.cost} 点，当前剩 ${fresh.points} 点）` }, { status: 400 });
  }
  spendPoints(card.id, -tool.cost);

  const job = createJob({
    cardId: card.id,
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

  enqueueJob(job.id);
  return NextResponse.json({
    jobId: job.id,
    pointsLeft: getCard(card.id)?.points ?? 0,
  });
}
