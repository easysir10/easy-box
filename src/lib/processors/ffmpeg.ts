import { spawn } from "child_process";
import ffmpegPath from "ffmpeg-static";

export const FFMPEG = process.env.FFMPEG_PATH || ffmpegPath || "ffmpeg";

export function runFfmpeg(args: string[], timeoutMs = 15 * 60_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", ...args], {
      windowsHide: true,
    });
    let err = "";
    p.stderr.on("data", (d: Buffer) => {
      err += d.toString();
      if (err.length > 8000) err = err.slice(-8000);
    });
    const timer = setTimeout(() => {
      p.kill("SIGKILL");
      reject(new Error("处理超时（超过 15 分钟）"));
    }, timeoutMs);
    p.on("error", (e) => {
      clearTimeout(timer);
      reject(new Error(`ffmpeg 启动失败：${e.message}`));
    });
    p.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`处理失败：${err.slice(-400) || `退出码 ${code}`}`));
      }
    });
  });
}
