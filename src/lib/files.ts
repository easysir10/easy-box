import fs from "fs";
import path from "path";
import JSZip from "jszip";

export const DATA_DIR = path.resolve(process.env.EASYBOX_DATA_DIR || ".data");
export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
export const OUTPUT_DIR = path.join(DATA_DIR, "outputs");
export const CHUNK_DIR = path.join(DATA_DIR, "chunks");

export function sanitizeName(name: string): string {
  const base = path
    .basename(name)
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, "_")
    .trim();
  return base.length > 0 ? base.slice(-120) : "file";
}

export function jobUploadDir(jobId: string): string {
  return path.join(UPLOAD_DIR, jobId);
}

export function jobOutputDir(jobId: string): string {
  return path.join(OUTPUT_DIR, jobId);
}

export function uploadChunkDir(uploadId: string): string {
  return path.join(CHUNK_DIR, uploadId);
}

export const LOCKED_SUBDIR = "_locked";

/** 免费预览工具的高清原件目录：未解锁前接口层不放行下载 */
export function jobLockedDir(jobId: string): string {
  return path.join(OUTPUT_DIR, jobId, LOCKED_SUBDIR);
}

export function listLockedFiles(jobId: string): { name: string; size: number }[] {
  const dir = jobLockedDir(jobId);
  if (!fs.existsSync(dir)) return [];
  // 下划线开头为内部文件（如 _pv 预览源图），永不进入可下载列表
  return fs
    .readdirSync(dir)
    .filter((name) => !name.startsWith("_"))
    .map((name) => ({ name, size: fs.statSync(path.join(dir, name)).size }))
    .sort((a, b) => a.name.localeCompare(b.name, "zh"));
}

export const PREVIEW_SUBDIR = "_pv";

/** 免费预览工具的页面展示源图（无水印、限分辨率）：仅预览接口按登录者提供，不进入任何下载列表 */
export function jobPreviewDir(jobId: string): string {
  return path.join(OUTPUT_DIR, jobId, PREVIEW_SUBDIR);
}

export function splitBase(name: string): { base: string; ext: string } {
  const ext = path.extname(name);
  return { base: name.slice(0, name.length - ext.length), ext };
}

export async function makeZip(entries: { name: string; buffer: Buffer }[], outPath: string): Promise<void> {
  const zip = new JSZip();
  for (const e of entries) zip.file(e.name, e.buffer);
  const buf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  fs.writeFileSync(outPath, buf);
}

export function listOutputFiles(dir: string): { name: string; size: number }[] {
  // 只列文件：免费预览工具的高清原件在 _locked 子目录，由解锁接口单独放行
  return fs
    .readdirSync(dir)
    .map((name) => ({ name, p: path.join(dir, name) }))
    .filter((e) => fs.statSync(e.p).isFile())
    .map((e) => ({ name: e.name, size: fs.statSync(e.p).size }))
    .sort((a, b) => Number(b.name.endsWith(".zip")) - Number(a.name.endsWith(".zip")) ||
      a.name.localeCompare(b.name, "zh", { numeric: true }));
}
