import fs from "fs";
import path from "path";
import JSZip from "jszip";

export const DATA_DIR = path.join(process.cwd(), ".data");
export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
export const OUTPUT_DIR = path.join(DATA_DIR, "outputs");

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
  return fs
    .readdirSync(dir)
    .map((name) => ({ name, size: fs.statSync(path.join(dir, name)).size }))
    .sort((a, b) => a.name.localeCompare(b.name, "zh"));
}
