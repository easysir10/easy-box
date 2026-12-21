import fs from "fs";
import path from "path";
import { FFMPEG, runFfmpeg } from "./ffmpeg";
import { spawn } from "child_process";
import { transcribe } from "../ai/whisper";
import { escapeFfFilterPath, findCjkFont } from "../cjkFont";
import { lockedDir } from "./preview";
import type { ProcessCtx } from "./index";

const MAX_MINUTES = 10;
const PREVIEW_LINES = 12;
const VIDEO_EXT = /\.(mp4|mov|mkv|avi|webm|flv|wmv|ts|m4v|3gp|mpg|mpeg)$/i;

/** 视频转字幕：ffmpeg 抽 16k 单声道 → whisper.cpp 转写 → SRT + 全文 TXT；可选把字幕烧进视频 */
export async function transcribeSubtitle(ctx: ProcessCtx): Promise<void> {
  const f = ctx.files[0]!;
  await assertDurationWithinLimit(f.path);

  const wav = path.join(ctx.outputDir, "_tmp_16k.wav");
  await runFfmpeg(["-i", f.path, "-vn", "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", wav]);

  const { srt, txt } = await transcribe(wav, String(ctx.params.lang || "auto"), ctx.outputDir, "sub");
  fs.rmSync(wav, { force: true });

  if (!srt.trim() && !txt.trim()) {
    throw new Error("未识别到语音内容，请确认素材中有人声且发音清晰");
  }

  const lock = lockedDir(ctx.outputDir);
  fs.mkdirSync(lock, { recursive: true });
  const srtBody = srt.startsWith("\ufeff") ? srt : `\ufeff${srt}`;
  fs.writeFileSync(path.join(lock, "字幕.srt"), srtBody, "utf8");
  fs.writeFileSync(path.join(lock, "字幕全文.txt"), txt, "utf8");

  const wantBurn = String(ctx.params.burn) === "on";
  const isVideo = VIDEO_EXT.test(f.name);
  let burned = false;
  let burnNote = "";
  if (wantBurn && !isVideo) {
    burnNote = "当前是音频文件，已跳过烧录（仅视频可烧字幕）。";
  } else if (wantBurn && isVideo) {
    // ffmpeg subtitles 滤镜在 Windows 上对中文路径不友好，烧录用纯英文临时名再改回
    const burnSrt = path.join(ctx.outputDir, "_burn.srt");
    const burnMp4 = path.join(lock, "_burned.mp4");
    fs.writeFileSync(burnSrt, srtBody, "utf8");
    try {
      await burnSubtitles(f.path, burnSrt, burnMp4);
      fs.renameSync(burnMp4, path.join(lock, "字幕烧录.mp4"));
      burned = true;
    } catch (e) {
      fs.rmSync(burnMp4, { force: true });
      burnNote = `烧录失败，已保留 SRT 可自行压入：${e instanceof Error ? e.message : String(e)}`.slice(0, 180);
    } finally {
      fs.rmSync(burnSrt, { force: true });
    }
  }

  const head = txt
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, PREVIEW_LINES)
    .join("\n");
  const extra = burned ? "、烧录视频" : "";
  const preview = [
    head || "已生成字幕文件。",
    "",
    `……（完整字幕${extra}解锁后下载）`,
    burnNote,
  ]
    .filter(Boolean)
    .join("\n");
  fs.writeFileSync(path.join(ctx.outputDir, "字幕_预览.txt"), preview, "utf8");
}

async function burnSubtitles(videoPath: string, srtPath: string, outPath: string): Promise<void> {
  const font = findCjkFont();
  const srtEsc = escapeFfFilterPath(srtPath);
  const style = font
    ? `FontName=${font.name},FontSize=22,Outline=1.5,Shadow=0,MarginV=36`
    : "FontSize=22,Outline=1.5,Shadow=0,MarginV=36";
  const fontsdir = font ? `:fontsdir='${escapeFfFilterPath(font.dir)}'` : "";
  const vf = `subtitles='${srtEsc}'${fontsdir}:force_style='${style}'`;
  await runFfmpeg([
    "-i",
    videoPath,
    "-vf",
    vf,
    "-map",
    "0:v:0",
    "-map",
    "0:a?",
    "-c:v",
    "libx264",
    "-crf",
    "20",
    "-preset",
    "veryfast",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-movflags",
    "+faststart",
    outPath,
  ]);
  if (!fs.existsSync(outPath) || fs.statSync(outPath).size < 1000) {
    throw new Error("烧录结果为空");
  }
}

/** 无 ffprobe，用 ffmpeg -i 的 stderr 解析时长；超限直接拒绝，避免长时间占住队列 */
async function assertDurationWithinLimit(filePath: string): Promise<void> {
  const stderr = await new Promise<string>((resolve) => {
    const p = spawn(FFMPEG, ["-hide_banner", "-i", filePath], { windowsHide: true });
    let err = "";
    p.stderr.on("data", (d: Buffer) => {
      err += d.toString();
    });
    p.on("close", () => resolve(err));
    p.on("error", () => resolve(err));
  });
  const m = stderr.match(/Duration:\s*(\d+):(\d+):(\d+)/);
  if (!m) return; // 读不到时长时不拦截，交给 whisper 超时兜底
  const minutes = Number(m[1]) * 60 + Number(m[2]) + Number(m[3]) / 60;
  if (minutes > MAX_MINUTES) {
    throw new Error(`单次仅支持 ${MAX_MINUTES} 分钟以内的素材（当前约 ${Math.round(minutes)} 分钟），请先用「视频片段截取」分段`);
  }
}
