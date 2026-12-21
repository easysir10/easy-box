import fs from "fs";
import path from "path";
import { Readable } from "stream";
import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { getTool } from "@/lib/pricing";
import { getJob, isJobUnlocked } from "@/lib/store";
import { jobLockedDir, jobOutputDir, listLockedFiles, sanitizeName } from "@/lib/files";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ jobId: string; name: string }> }
) {
  const { jobId, name } = await params;
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const job = await getJob(jobId);
  if (!job || job.userId !== user.id || job.status !== "done" || !job.outputs.length) {
    return NextResponse.json({ error: "文件不存在" }, { status: 404 });
  }
  const safe = sanitizeName(name);
  const def = getTool(job.tool);
  const lockedFile =
    def?.previewFree && job.status === "done"
      ? listLockedFiles(jobId).find((o) => o.name === safe)
      : undefined;
  if (!lockedFile && !job.outputs.some((o) => o.name === safe)) {
    return NextResponse.json({ error: "文件已过期或不存在" }, { status: 404 });
  }
  if (lockedFile && !(await isJobUnlocked(jobId))) {
    return NextResponse.json({ error: "高清文件需解锁后下载", needUnlock: true }, { status: 403 });
  }
  const p = lockedFile ? path.join(jobLockedDir(jobId), safe) : path.join(jobOutputDir(jobId), safe);
  if (!fs.existsSync(p)) return NextResponse.json({ error: "文件已过期" }, { status: 404 });
  const stat = fs.statSync(p);
  const imageType = new URL(req.url).searchParams.get("view") === "1"
    ? ({ ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" } as Record<string, string>)[path.extname(safe).toLowerCase()]
    : undefined;
  const stream = Readable.toWeb(fs.createReadStream(p)) as unknown as ReadableStream<Uint8Array>;
  return new Response(stream, {
    headers: {
      "Content-Type": imageType ?? "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "Content-Length": String(stat.size),
      "Content-Disposition": `${imageType ? "inline" : "attachment"}; filename="download${path.extname(safe)}"; filename*=UTF-8''${encodeURIComponent(safe)}`,
    },
  });
}
