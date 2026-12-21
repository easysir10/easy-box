import { spawn } from "child_process";
import ffmpegPath from "ffmpeg-static";

export const FFMPEG = process.env.FFMPEG_PATH || ffmpegPath || "ffmpeg";

export function probeMedia(file: string): Promise<{ duration: number; width: number; height: number; hasAudio: boolean }> {
  return new Promise((resolve, reject) => {
    const p = spawn(FFMPEG, ["-hide_banner", "-i", file], { windowsHide: true });
    const timer = setTimeout(() => {
      p.kill("SIGKILL");
      reject(new Error("读取视频信息超时，请检查文件"));
    }, 20000);
    let err = "";
    p.stderr.on("data", (d: Buffer) => {
      err += d.toString();
      if (err.length > 12000) err = err.slice(-12000);
    });
    p.on("error", (e) => reject(new Error(`ffmpeg 启动失败：${e.message}`)));
    p.on("close", () => {
      clearTimeout(timer);
      const dur = err.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
      const vid = err.split("\n").find(line => line.includes("Video:") && !line.includes("attached pic"))
        ?.match(/\b(\d{2,5})x(\d{2,5})\b/);
      if (!vid) return reject(new Error("没有可用的视频轨道，请上传视频文件"));
      if (!dur) {
        reject(new Error("无法读取视频时长，请换一个可播放的文件"));
        return;
      }
      resolve({
        duration: Number(dur[1]) * 3600 + Number(dur[2]) * 60 + Number(dur[3]),
        width: vid ? Number(vid[1]) : 0,
        height: vid ? Number(vid[2]) : 0,
        hasAudio: /Audio:/.test(err),
      });
    });
  });
}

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
