import fs from "fs";
import path from "path";
import sharp from "sharp";
import { makeZip, splitBase } from "../files";
import { removeBackground } from "../ai/matting";
import { uniqueName } from "./images";
import { lockedDir, makePreviewImage, pvDir } from "./preview";
import type { ProcessCtx } from "./index";

/** AI 抠图：批量去背景出透明 PNG / 白底 JPG；高清放锁定目录，免费出首图预览 */
export async function mattingImages(ctx: ProcessCtx): Promise<void> {
  const whiteBg = String(ctx.params.bg) === "white";
  const entries: { name: string; buffer: Buffer }[] = [];
  const used = new Set<string>();
  let first: Buffer | null = null;

  for (const f of ctx.files) {
    const input = await fs.promises.readFile(f.path);
    const cut = await removeBackground(input);
    const base = splitBase(f.name).base.slice(0, 60) || "image";
    let buf: Buffer;
    let ext: string;
    if (whiteBg) {
      buf = await sharp(cut.png).flatten({ background: "#ffffff" }).jpeg({ quality: 92, mozjpeg: true }).toBuffer();
      ext = "jpg";
    } else {
      buf = await sharp(cut.png).png({ compressionLevel: 9 }).toBuffer();
      ext = "png";
    }
    entries.push({ name: uniqueName(used, `${base}_抠图.${ext}`), buffer: buf });
    if (!first) first = buf;
  }

  const lock = lockedDir(ctx.outputDir);
  fs.mkdirSync(lock, { recursive: true });
  if (entries.length === 1) {
    fs.writeFileSync(path.join(lock, entries[0]!.name), entries[0]!.buffer);
  } else {
    await makeZip(entries, path.join(lock, "抠图打包.zip"));
  }
  // 页面内展示：无水印低分辨率透明底图（_pv 目录，仅预览接口按登录者提供，不进下载列表）
  const pvBuf = await sharp(first!)
    .resize({ width: 720, height: 720, fit: "inside", withoutEnlargement: true })
    .png()
    .toBuffer();
  const pvPath = pvDir(ctx.outputDir);
  fs.mkdirSync(pvPath, { recursive: true });
  fs.writeFileSync(path.join(pvPath, "preview.png"), pvBuf);

  // 免费下载：带水印版；_locked 里的高清件解锁后才可下载且不带水印
  fs.writeFileSync(
    path.join(ctx.outputDir, "抠图_免费下载_带水印.jpg"),
    await makePreviewImage(first!, "EasyBox · 解锁下载无水印")
  );
}
