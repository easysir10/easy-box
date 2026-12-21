import fs from "fs";
import path from "path";
import { Readable } from "stream";
import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { getTool } from "@/lib/pricing";
import { getJob } from "@/lib/store";
import { jobPreviewDir } from "@/lib/files";

const MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
};

/** 页面内无水印效果预览：仅任务本人可见，源图为处理器限好分辨率的干净图（_pv，不进下载列表） */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const job = await getJob(id);
  if (!job || job.userId !== user.id || job.status !== "done") {
    return NextResponse.json({ error: "任务不存在" }, { status: 404 });
  }
  const tool = getTool(job.tool);
  if (!tool?.previewFree) return NextResponse.json({ error: "任务不存在" }, { status: 404 });

  const dir = jobPreviewDir(id);
  if (!fs.existsSync(dir)) return NextResponse.json({ error: "预览不存在" }, { status: 404 });
  const file = fs
    .readdirSync(dir)
    .filter((f) => !f.startsWith("_"))
    .find((f) => MIME[path.extname(f).toLowerCase()]);
  if (!file) return NextResponse.json({ error: "预览不存在" }, { status: 404 });

  const p = path.join(dir, file);
  const stat = fs.statSync(p);
  const stream = Readable.toWeb(fs.createReadStream(p)) as unknown as ReadableStream<Uint8Array>;
  return new Response(stream, {
    headers: {
      "Content-Type": MIME[path.extname(file).toLowerCase()]!,
      "Content-Length": String(stat.size),
      "Content-Disposition": `inline; filename="preview${path.extname(file)}"`,
      // 无水印预览不落共享缓存；浏览器内存缓存可接受（分辨率受限，不是交付件）
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
