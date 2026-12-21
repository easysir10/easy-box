import path from "path";
import sharp from "sharp";
import { buildWatermarkSvg } from "../watermarkSvg";

/** 免费预览工具的高清原件写到此子目录，接口层按解锁状态放行 */
export const LOCKED_SUBDIR = "_locked";

export function lockedDir(outputDir: string): string {
  return path.join(outputDir, LOCKED_SUBDIR);
}

/** 页面内展示用的干净预览源图目录（无水印、限分辨率），免费下载文件仍是带水印版 */
export function pvDir(outputDir: string): string {
  return path.join(outputDir, "_pv");
}

/** 预览图：限高 480px、平铺水印、压至 JPEG，用于免费展示 */
export async function makePreviewImage(
  input: Buffer,
  text = "EasyBox 预览 · 下载高清请解锁"
): Promise<Buffer> {
  const base = await sharp(input).rotate().toBuffer({ resolveWithObject: true });
  const height = Math.min(480, base.info.height ?? 480);
  const small = await sharp(base.data).resize({ height, withoutEnlargement: true }).toBuffer();
  const meta = await sharp(small).metadata();
  const wm = buildWatermarkSvg(meta.width ?? 320, meta.height ?? 240, {
    text,
    position: "tile",
    opacity: 0.55,
    fontSize: Math.max(18, Math.round(height / 14)),
    fill: "#0f172a",
  });
  return sharp(small)
    .flatten({ background: "#ffffff" })
    .composite([{ input: Buffer.from(wm.svg), gravity: wm.gravity }])
    .jpeg({ quality: 80, mozjpeg: true })
    .toBuffer();
}
