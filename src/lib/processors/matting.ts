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
  const canvas = ctx.params.canvas === "custom" ? Number(ctx.params.side ?? 1200)
    : ["800", "1000"].includes(String(ctx.params.canvas)) ? Number(ctx.params.canvas) : 0;
  const entries: { name: string; buffer: Buffer }[] = [];
  const used = new Set<string>();
  let first: Buffer | null = null;

  for (const f of ctx.files) {
    const input = await fs.promises.readFile(f.path);
    const cut = await removeBackground(input);
    const base = splitBase(f.name).base.slice(0, 60) || "image";
    let composed = cut.png;
    if (canvas > 0) {
      if (!cut.bbox) throw new Error(`${base} 未检测到商品主体，请换一张背景更清晰的图片`);
      const { x0, x1, y0, y1 } = cut.bbox;
      const pad = Math.round(canvas * Number(ctx.params.margin ?? 5) / 100);
      const inner = canvas - pad * 2;
      const fitted = await sharp(cut.png)
        .extract({ left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 })
        .resize({ width: inner, height: inner, fit: "inside" })
        .png()
        .toBuffer();
      composed = await sharp({
        create: {
          width: canvas,
          height: canvas,
          channels: 4,
          background: whiteBg ? { r: 255, g: 255, b: 255, alpha: 1 } : { r: 0, g: 0, b: 0, alpha: 0 },
        },
      })
        .composite([{ input: fitted, gravity: "centre" }])
        .png()
        .toBuffer();
    }
    let buf: Buffer;
    let ext: string;
    if (whiteBg) {
      buf = await sharp(composed).flatten({ background: "#ffffff" }).jpeg({ quality: 92, mozjpeg: true }).toBuffer();
      ext = "jpg";
    } else {
      buf = await sharp(composed).png({ compressionLevel: 9 }).toBuffer();
      ext = "png";
    }
    const meta = await sharp(buf).metadata();
    if (canvas && (meta.width !== canvas || meta.height !== canvas)) throw new Error("商品图画布尺寸不符");
    entries.push({ name: uniqueName(used, `${base}_抠图.${ext}`), buffer: buf });
    if (!first) first = buf;
  }

  const lock = lockedDir(ctx.outputDir);
  fs.mkdirSync(lock, { recursive: true });
  for (const entry of entries) await fs.promises.writeFile(path.join(lock, entry.name), entry.buffer);
  if (entries.length > 1) {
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
