import fs from "fs";
import path from "path";
import { Readable } from "stream";
import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { getJob } from "@/lib/store";
import { jobOutputDir, sanitizeName } from "@/lib/files";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ jobId: string; name: string }> }
) {
  const { jobId, name } = await params;
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const job = await getJob(jobId);
  if (!job || job.userId !== user.id || job.status !== "done") {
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
