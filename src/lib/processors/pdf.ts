import fs from "fs";
import path from "path";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { makeZip, splitBase } from "../files";
import { buildWatermark } from "./images";
import { FONT_FAMILY, textWidth } from "../watermarkSvg";
import type { ProcessCtx } from "./index";

export async function loadPdf(p: string): Promise<PDFDocument> {
  const doc = await PDFDocument.load(await fs.promises.readFile(p), { ignoreEncryption: true });
  if (doc.isEncrypted) {
    // ignoreEncryption 只是跳过检查，加密文档拷页会得到空白内容，明确拒绝并退点
    throw new Error("该 PDF 带密码保护（已加密），暂不支持处理，请先解除密码后再上传");
  }
  return doc;
}

export async function mergePdfs(ctx: ProcessCtx): Promise<void> {
  const dest = await PDFDocument.create();
  for (const f of ctx.files) {
    const src = await loadPdf(f.path);
    const pages = await dest.copyPages(src, src.getPageIndices());
    pages.forEach((pg) => dest.addPage(pg));
  }
  const bytes = await dest.save();
  await fs.promises.writeFile(path.join(ctx.outputDir, "合并.pdf"), bytes);
}

export async function splitPdf(ctx: ProcessCtx): Promise<void> {
  const f = ctx.files[0];
  const src = await loadPdf(f.path);
  const { base } = splitBase(f.name);
  const mode = String(ctx.params.mode) === "range" ? "range" : "each";

  if (mode === "each") {
    const entries: { name: string; buffer: Buffer }[] = [];
    for (let i = 0; i < src.getPageCount(); i++) {
      const doc = await PDFDocument.create();
      const [pg] = await doc.copyPages(src, [i]);
      doc.addPage(pg);
      entries.push({ name: `${base}_第${i + 1}页.pdf`, buffer: Buffer.from(await doc.save()) });
    }
    await makeZip(entries, path.join(ctx.outputDir, "单页拆分.zip"));
    return;
  }

  const indices = parseRanges(String(ctx.params.ranges ?? ""), src.getPageCount());
  if (indices.length === 0) throw new Error("页码范围无效，示例：1-3,5,8-10");
  const doc = await PDFDocument.create();
  const pages = await doc.copyPages(src, indices);
  pages.forEach((pg) => doc.addPage(pg));
  await fs.promises.writeFile(path.join(ctx.outputDir, "提取页面.pdf"), await doc.save());
}

export async function imagesToPdf(ctx: ProcessCtx): Promise<void> {
  const doc = await PDFDocument.create();
  const a4 = String(ctx.params.page) === "a4";
  for (const f of ctx.files) {
    let bytes: Uint8Array = await fs.promises.readFile(f.path);
    let embed;
    const isPng = /\.png$/i.test(f.name);
    const isJpg = /\.jpe?g$/i.test(f.name);
    if (!isPng && !isJpg) {
      bytes = await sharp(bytes).jpeg({ quality: 90 }).toBuffer();
      embed = await doc.embedJpg(bytes);
    } else {
      embed = isPng ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
    }
    if (a4) {
      const page = doc.addPage([595.28, 841.89]);
      const margin = 24;
      const maxW = page.getWidth() - margin * 2;
      const maxH = page.getHeight() - margin * 2;
      const scale = Math.min(maxW / embed.width, maxH / embed.height, 1);
      const w = embed.width * scale;
      const h = embed.height * scale;
      page.drawImage(embed, {
        x: (page.getWidth() - w) / 2,
        y: (page.getHeight() - h) / 2,
        width: w,
        height: h,
      });
    } else {
      // 像素按 96dpi 折算成 pt
      const page = doc.addPage([(embed.width * 72) / 96, (embed.height * 72) / 96]);
      page.drawImage(embed, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() });
    }
  }
  await fs.promises.writeFile(path.join(ctx.outputDir, "图片合并.pdf"), await doc.save());
}

/** "1-3,5,8-10" → 0-based 页索引 */
export function parseRanges(input: string, pageCount: number): number[] {
  const out: number[] = [];
  const seen = new Set<number>();
  for (const part of input.split(/[,，\s]+/)) {
    const m = part.match(/^(\d+)(?:-(\d+))?$/);
    if (!m) continue;
    const a = parseInt(m[1]!, 10);
    const b = m[2] ? parseInt(m[2], 10) : a;
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    for (let n = lo; n <= hi; n++) {
      if (n >= 1 && n <= pageCount && !seen.has(n - 1)) {
        seen.add(n - 1);
        out.push(n - 1);
      }
    }
  }
  return out;
}

/** PDF 加页码 / 文字水印：水印复用 SVG 引擎（系统字体，支持中文），渲染成 PNG 叠加到每页 */
export async function stampPdf(ctx: ProcessCtx): Promise<void> {
  const f = ctx.files[0];
  const src = await loadPdf(f.path);
  const mode = String(ctx.params.mode) === "watermark" ? "watermark" : "pagenum";
  const fontSize = Math.max(12, Math.min(120, Math.round(Number(ctx.params.fontSize) || 36)));
  const opacity = Math.max(10, Math.min(100, Math.round(Number(ctx.params.opacity) || 30))) / 100;
  const text = String(ctx.params.text ?? "").trim();
  const position = String(ctx.params.position) === "center" || String(ctx.params.position) === "bottom-right"
    ? String(ctx.params.position)
    : "tile";
  if (mode === "watermark" && !text) throw new Error("水印文字不能为空");

  const pages = src.getPages();
  const { base } = splitBase(f.name);
  for (const [i, page] of pages.entries()) {
    const pw = page.getWidth();
    const ph = page.getHeight();
    let overlay: Buffer;
    let place: { x: number; y: number; width: number; height: number };
    if (mode === "pagenum") {
      const label = `${i + 1} / ${pages.length}`;
      const svg =
        `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(pw)}" height="${Math.ceil(ph)}">` +
        `<text x="${pw / 2}" y="${ph - fontSize * 0.8}" text-anchor="middle" font-family="${FONT_FAMILY}" ` +
        `font-size="${fontSize}" fill="#475569" fill-opacity="0.85">${label}</text></svg>`;
      overlay = await sharp(Buffer.from(svg)).png().toBuffer();
      place = { x: 0, y: 0, width: pw, height: ph };
    } else {
      const wm = buildWatermark(pw, ph, {
        text,
        position: position as "tile" | "center" | "bottom-right",
        opacity,
        fontSize,
        fill: "#64748b",
      });
      overlay = await sharp(wm.input).png().toBuffer();
      if (wm.gravity) {
        // sharp gravity 与 PDF 坐标系换算：PDF 原点在左下角
        const x = wm.gravity === "south east" ? pw - wm.width : (pw - wm.width) / 2;
        const y = wm.gravity === "south east" || wm.gravity === "south" ? 0 : (ph - wm.height) / 2;
        place = { x, y, width: wm.width, height: wm.height };
      } else {
        place = { x: 0, y: 0, width: wm.width, height: wm.height };
      }
    }
    const embed = await src.embedPng(overlay);
    page.drawImage(embed, place);
  }
  const out = mode === "watermark" ? `${base}_水印.pdf` : `${base}_页码.pdf`;
  await fs.promises.writeFile(path.join(ctx.outputDir, out), await src.save());
}
