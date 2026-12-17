import fs from "fs";
import path from "path";
import { runFfmpeg } from "./ffmpeg";
import type { ProcessCtx } from "./index";

const CRF: Record<string, string> = { high: "20", balanced: "26", extreme: "33" };

export async function compressVideo(ctx: ProcessCtx): Promise<void> {
  const f = ctx.files[0];
  const crf = CRF[String(ctx.params.level)] ?? CRF.balanced;
  const base = split(f.name);
  const out = path.join(ctx.outputDir, `${base}_压缩.mp4`);
  await runFfmpeg([
    "-i", f.path,
    "-c:v", "libx264",
    "-crf", crf,
    "-preset", "veryfast",
    "-c:a", "aac",
    "-b:a", "128k",
    "-movflags", "+faststart",
    out,
  ]);
}

export async function extractAudio(ctx: ProcessCtx): Promise<void> {
  const f = ctx.files[0];
  const format = String(ctx.params.format) === "m4a" ? "m4a" : "mp3";
  const base = split(f.name);
  const out = path.join(ctx.outputDir, `${base}.${format}`);
  if (format === "mp3") {
    await runFfmpeg(["-i", f.path, "-vn", "-c:a", "libmp3lame", "-q:a", "4", out]);
  } else {
    await runFfmpeg(["-i", f.path, "-vn", "-c:a", "aac", "-b:a", "160k", out]);
  }
}

export async function cutAudio(ctx: ProcessCtx): Promise<void> {
  const f = ctx.files[0];
  const start = Math.max(0, Number(ctx.params.start) || 0);
  const end = Number(ctx.params.end);
  if (!Number.isFinite(end) || end <= start) {
    throw new Error("结束时间必须大于开始时间");
  }
  const base = split(f.name);
  const out = path.join(ctx.outputDir, `${base}_剪辑.mp3`);
  await runFfmpeg(["-i", f.path, "-ss", String(start), "-to", String(end), "-c:a", "libmp3lame", "-q:a", "4", out]);
}

function split(name: string): string {
  const ext = path.extname(name);
  const base = path.basename(name, ext).slice(0, 60) || "file";
  return base;
}

export function ensureOutputTmp(ctx: ProcessCtx, name: string): string {
  const p = path.join(ctx.outputDir, name);
  fs.mkdirSync(ctx.outputDir, { recursive: true });
  return p;
}
