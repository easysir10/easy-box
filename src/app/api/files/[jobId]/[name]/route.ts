import fs from "fs";
import path from "path";
import { Readable } from "stream";
import { NextResponse } from "next/server";
import { currentCard } from "@/lib/auth";
import { getJob } from "@/lib/store";
import { jobOutputDir, sanitizeName } from "@/lib/files";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ jobId: string; name: string }> }
) {
  const { jobId, name } = await params;
  const card = await currentCard();
  if (!card) return NextResponse.json({ error: "请先激活卡密" }, { status: 401 });
  const job = getJob(jobId);
  if (!job || job.cardId !== card.id || job.status !== "done") {
    return NextResponse.json({ error: "文件不存在" }, { status: 404 });
  }
  const safe = sanitizeName(name);
  if (!job.outputs.some((o) => o.name === safe)) {
    return NextResponse.json({ error: "文件已过期或不存在" }, { status: 404 });
  }
  const p = path.join(jobOutputDir(jobId), safe);
  if (!fs.existsSync(p)) return NextResponse.json({ error: "文件已过期" }, { status: 404 });
  const stat = fs.statSync(p);
  const stream = Readable.toWeb(fs.createReadStream(p)) as unknown as ReadableStream<Uint8Array>;
  return new Response(stream, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(stat.size),
      "Content-Disposition": `attachment; filename="download"; filename*=UTF-8''${encodeURIComponent(safe)}`,
    },
  });
}
