import fs from "fs";
import path from "path";
import JSZip from "jszip";
import sharp from "sharp";
import { PDFDocument } from "pdf-lib";
import { jobLockedDir, listLockedFiles, listOutputFiles } from "./files";

export async function assertJobQuality(
  toolId: string,
  params: Record<string, string | number>,
  outputDir: string,
  jobId: string
) {
  const outputs = listOutputFiles(outputDir);
  if (!outputs.length || outputs.some(o => !o.size)) throw new Error("未生成有效输出，请检查上传文件");

  if (toolId === "image-shrink") {
    const target = Math.max(5, Number(params.targetKB) || 50) * 1024;
    const zipPath = path.join(outputDir, outputs[0]!.name);
    const zip = await JSZip.loadAsync(fs.readFileSync(zipPath));
    for (const [name, file] of Object.entries(zip.files)) {
      if (file.dir) continue;
      const buf = await file.async("nodebuffer");
      if (buf.length > target) throw new Error(`${name} 仍超过目标大小`);
    }
  }

  if (toolId === "video-compress" && String(params.mode) === "target") {
    const target = Math.max(5, Number(params.targetMB) || 20) * 1024 * 1024;
    if (outputs[0]!.size > target) throw new Error("压缩结果仍超过目标大小");
  }

  if (toolId === "pdf-compress") {
    const target = Math.max(1, Number(params.targetMB) || 10) * 1024 * 1024;
    if (outputs[0]!.size > target) throw new Error("PDF 压缩结果仍超过目标大小");
  }

  if (toolId === "idphoto") {
    const locked = listLockedFiles(jobId).filter((f) => f.name.endsWith(".jpg") && !f.name.includes("排版"));
    if (!locked.length) throw new Error("未生成证件照");
    const targetKB = Math.max(0, Number(params.targetKB) || 0);
    for (const file of locked) {
      const buf = fs.readFileSync(path.join(jobLockedDir(jobId), file.name));
      const meta = await sharp(buf).metadata();
      if (!meta.width || !meta.height) throw new Error("证件照尺寸无效");
      if (buf.length < Number(params.minKB ?? 0) * 1024) throw new Error("证件照低于大小下限");
      if (targetKB > 0 && buf.length > targetKB * 1024) throw new Error("证件照仍超过目标大小");
    }
  }

  if (toolId === "image-matting" && !listLockedFiles(jobId).length) {
    throw new Error("未生成抠图结果");
  }

  if (toolId === "pdf-organize") {
    const pdf = outputs.find((o) => /\.pdf$/i.test(o.name));
    if (!pdf) throw new Error("未生成整理后的 PDF");
    const doc = await PDFDocument.load(fs.readFileSync(path.join(outputDir, pdf.name)), { ignoreEncryption: true });
    if (doc.isEncrypted || doc.getPageCount() < 1) throw new Error("整理的 PDF 无效");
  }

  if (toolId === "pdf-to-images") {
    const images = outputs.filter((o) => /\.(png|jpe?g)$/i.test(o.name));
    if (!images.length) throw new Error("未生成 PDF 页面图片");
    for (const image of images) {
      const meta = await sharp(path.join(outputDir, image.name)).metadata();
      if (!meta.width || !meta.height) throw new Error(`${image.name} 不是有效图片`);
    }
  }
}
