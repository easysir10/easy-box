import fs from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { getTool } from "@/lib/pricing";
import { getJob, isJobUnlocked } from "@/lib/store";
import { jobUploadDir } from "@/lib/files";

export const dynamic = "force-dynamic";

/** 抠图局部修复编辑器读取原图：仅任务所有者、仅透明抠图且解锁后放行。 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const { id } = await params;
  const job = await getJob(id);
  if (!job || job.userId !== user.id) return NextResponse.json({ error: "任务不存在" }, { status: 404 });
  if (job.tool !== "image-matting" || !getTool(job.tool)?.previewFree) {
    return NextResponse.json({ error: "该任务不支持局部修复" }, { status: 400 });
  }
  if (job.status !== "done" || !job.files.length) {
    return NextResponse.json({ error: "结果尚未完成或文件已过期" }, { status: 410 });
  }
  if (!(await isJobUnlocked(job.id))) {
    return NextResponse.json({ error: "解锁透明底原件后才能使用局部修复" }, { status: 403 });
  }
  const first = job.files[0]!;
  const root = jobUploadDir(job.id);
  const filePath = path.resolve(root, first.name);
  if (!filePath.startsWith(path.resolve(root) + path.sep)) {
    return NextResponse.json({ error: "原图路径无效" }, { status: 400 });
  }
  try {
    const buf = await fs.promises.readFile(filePath);
    const ext = path.extname(first.name).toLowerCase();
    const type = ext === ".png" ? "image/png"
      : ext === ".webp" ? "image/webp"
        : ext === ".gif" ? "image/gif"
          : "image/jpeg";
    return new NextResponse(buf, {
      headers: {
        "Content-Type": type,
        "Content-Length": String(buf.length),
        "Cache-Control": "private, no-store",
        "Content-Disposition": "inline",
      },
    });
  } catch {
    return NextResponse.json({ error: "原图已删除或过期" }, { status: 404 });
  }
}
