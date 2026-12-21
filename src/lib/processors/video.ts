import fs from "fs";
import path from "path";
import { probeMedia, runFfmpeg } from "./ffmpeg";
import type { ProcessCtx } from "./index";

const CRF: Record<string, string> = { high: "20", balanced: "26", extreme: "33" };

async function verifyCompression(input: string, output: string, source: Awaited<ReturnType<typeof probeMedia>>) {
  if (fs.statSync(output).size >= fs.statSync(input).size) throw new Error("当前设置未减小文件，请提高压缩强度");
  const result = await probeMedia(output);
  if (result.duration <= 0 || Math.abs(source.duration - result.duration) > Math.max(0.5, source.duration * 0.005) ||
      (source.hasAudio && !result.hasAudio)) throw new Error("压缩后时长或音轨异常，请更换源文件");
  await runFfmpeg(["-xerror", "-i", output, "-map", "0:V:0", "-frames:v", "1", "-f", "null", "-"], 30000);
}

export async function compressVideo(ctx: ProcessCtx): Promise<void> {
  if (String(ctx.params.mode) === "target") return compressVideoToSize(ctx);
  const f = ctx.files[0];
  const crf = CRF[String(ctx.params.level)] ?? CRF.balanced;
  const base = split(f.name);
  const out = path.join(ctx.outputDir, `${base}_压缩.mp4`);
  const source = await probeMedia(f.path);
  await runFfmpeg([
    "-i", f.path,
    "-map", "0:V:0", "-map", "0:a:0?", "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2",
    "-c:v", "libx264",
    "-crf", crf,
    "-preset", "veryfast",
    // RGB/10bit 源不加此参数会输出 yuv444p/高位深 H.264，微信/手机/浏览器无法解码
    "-pix_fmt", "yuv420p",
    "-c:a", "aac",
    "-b:a", "128k",
    "-movflags", "+faststart",
    out,
  ]);
  ensureOutput(out);
  await verifyCompression(f.path, out, source);
}

async function compressVideoToSize(ctx: ProcessCtx): Promise<void> {
  const f = ctx.files[0]!;
  const targetMB = Math.min(200, Math.max(5, Number(ctx.params.targetMB) || 20));
  const targetBytes = targetMB * 1024 * 1024;
  const info = await probeMedia(f.path);
  if (!(info.duration > 0.2)) throw new Error("视频时长过短，无法按目标大小压缩");
  const audioK = info.hasAudio ? 96 : 0;
  let videoK = Math.floor((targetBytes * 8 * 0.9) / info.duration / 1000) - audioK;
  if (videoK < 80) throw new Error(`时长较长，请缩短视频或将目标提高到至少 ${Math.ceil((80 + audioK) * 1000 * info.duration / 8 / 0.9 / 1048576)} MB`);
  videoK = Math.min(videoK, 50000);
  const base = split(f.name);
  const out = path.join(ctx.outputDir, `${base}_${targetMB}MB.mp4`);

  for (let attempt = 0; attempt < 3; attempt++) {
    const edge = attempt === 2 ? 640 : videoK < 280 ? 854 : videoK < 500 ? 1280 : 4096;
    const args = ["-i", f.path, "-map", "0:V:0", "-map", "0:a:0?", "-vf",
      `scale=w='min(iw,${edge})':h='min(ih,${edge})':force_original_aspect_ratio=decrease:force_divisible_by=2`];
    args.push(
      "-c:v", "libx264",
      "-b:v", `${videoK}k`,
      "-maxrate", `${Math.round(videoK * 1.15)}k`,
      "-bufsize", `${videoK * 2}k`,
      "-preset", "veryfast",
      "-pix_fmt", "yuv420p",
      "-movflags", "+faststart"
    );
    if (info.hasAudio) args.push("-c:a", "aac", "-b:a", `${audioK}k`);
    else args.push("-an");
    args.push(out);
    await runFfmpeg(args);
    ensureOutput(out);
    const size = fs.statSync(out).size;
    if (size <= targetBytes) return verifyCompression(f.path, out, info);
    videoK = Math.max(60, Math.floor(videoK * (targetBytes / size) * 0.9));
  }
  throw new Error(`无法压到 ${targetMB}MB 以内，请缩短视频或提高目标大小`);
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
  ensureOutput(out, 1000);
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
  ensureOutput(out, 1000);
}

/** 校验 ffmpeg 产出非空（如 -ss 超出时长会"成功"输出空文件，不能照常扣点） */
function ensureOutput(out: string, minBytes = 1): void {
  const size = fs.existsSync(out) ? fs.statSync(out).size : 0;
  if (size < minBytes) {
    throw new Error(
      minBytes > 1
        ? "处理结果为空，请检查文件与参数（如剪辑范围是否超出音频时长）"
        : "处理结果为空，源文件可能已损坏"
    );
  }
}

export async function convertVideo(ctx: ProcessCtx): Promise<void> {
  const f = ctx.files[0];
  const base = split(f.name);
  const out = path.join(ctx.outputDir, `${base}.mp4`);
  await runFfmpeg([
    "-i", f.path,
    "-c:v", "libx264",
    "-crf", "18",
    "-preset", "veryfast",
    "-pix_fmt", "yuv420p",
    "-c:a", "aac",
    "-b:a", "192k",
    "-movflags", "+faststart",
    out,
  ]);
  ensureOutput(out);
}

export async function cutVideo(ctx: ProcessCtx): Promise<void> {
  const f = ctx.files[0];
  const start = Math.max(0, Number(ctx.params.start) || 0);
  const end = Number(ctx.params.end);
  if (!Number.isFinite(end) || end <= start) {
    throw new Error("结束时间必须大于开始时间");
  }
  const duration = end - start;
  const base = split(f.name);
  const out = path.join(ctx.outputDir, `${base}_片段.mp4`);
  await runFfmpeg([
    "-ss", String(start),
    "-i", f.path,
    "-t", String(duration),
    "-c:v", "libx264",
    "-crf", "20",
    "-preset", "veryfast",
    "-pix_fmt", "yuv420p",
    "-c:a", "aac",
    "-b:a", "128k",
    "-movflags", "+faststart",
    out,
  ]);
  ensureOutput(out);
}

const VIDEO_EXTS = /\.(mp4|mov|mkv|avi|webm|flv|wmv|ts|m4v|3gp|mpg|mpeg)$/i;
const IMAGE_EXTS = /\.(jpe?g|png|webp|bmp|gif|tiff?|avif)$/i;

/** GIF 制作：单个视频 → 视频转 GIF；多张图片 → 按顺序合成 GIF */
export async function makeGif(ctx: ProcessCtx): Promise<void> {
  const f = ctx.files[0];
  const fps = clampNum(ctx.params.fps, 5, 24, 12);
  const width = clampNum(ctx.params.width, 100, 1080, 480);
  const vf = `fps=${fps},scale=${width}:-2:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse`;
  const out = path.join(ctx.outputDir, `${split(f.name)}.gif`);

  if (ctx.files.length === 1 && VIDEO_EXTS.test(f.name)) {
    // 可选裁剪：只取 start→end 一段转 GIF
    const s = Number(ctx.params.start);
    const e = Number(ctx.params.end);
    const trim =
      Number.isFinite(s) && Number.isFinite(e) && e > s
        ? ["-ss", String(Math.max(0, s)), "-t", String(e - s)]
        : [];
    await runFfmpeg([...trim, "-i", f.path, "-vf", vf, "-loop", "0", out]);
    ensureOutput(out);
    return;
  }

  const imgs = ctx.files.filter((x) => IMAGE_EXTS.test(x.name));
  if (imgs.length >= 2 && imgs.length === ctx.files.length) {
    const listPath = path.join(ctx.outputDir, "concat.txt");
    const dur = (1 / fps).toFixed(3);
    const lines: string[] = [];
    for (const img of imgs) {
      lines.push(`file '${path.resolve(img.path).replace(/\\/g, "/").replace(/'/g, "'\\''")}'`);
      lines.push(`duration ${dur}`);
    }
    // concat demuxer 要求最后一个 file 重复出现一次，末帧时长才生效
    lines.push(`file '${path.resolve(imgs[imgs.length - 1]!.path).replace(/\\/g, "/").replace(/'/g, "'\\''")}'`);
    fs.writeFileSync(listPath, lines.join("\n"));
    await runFfmpeg(["-f", "concat", "-safe", "0", "-i", listPath, "-vf", vf, "-loop", "0", out]);
    ensureOutput(out);
    return;
  }

  throw new Error("请上传 1 个视频，或至少 2 张图片（不能混传）");
}

export async function convertAudio(ctx: ProcessCtx): Promise<void> {
  const f = ctx.files[0];
  const format = ["mp3", "m4a", "wav"].includes(String(ctx.params.format)) ? String(ctx.params.format) : "mp3";
  const base = split(f.name);
  const out = path.join(ctx.outputDir, `${base}.${format}`);
  const codecArgs =
    format === "mp3"
      ? ["-c:a", "libmp3lame", "-q:a", "3"]
      : format === "m4a"
        ? ["-c:a", "aac", "-b:a", "192k"]
        : ["-c:a", "pcm_s16le"];
  await runFfmpeg(["-i", f.path, "-vn", ...codecArgs, out]);
  ensureOutput(out, 1000);
}

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function split(name: string): string {
  const ext = path.extname(name);
  const base = path.basename(name, ext).slice(0, 60) || "file";
  return base;
}
