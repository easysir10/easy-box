import fs from "fs";
import path from "path";
import { degrees, PDFDocument } from "pdf-lib";
import { splitBase } from "../files";
import type { ProcessCtx } from "./index";
import { loadPdf } from "./pdf";
import { resolveGhostscript, runGhostscript } from "./pdfcompress";

/** 解析页面顺序：空 = 全部；支持重排、删除、反向范围和重复页去重。 */
export function parsePageSequence(input: string, pageCount: number): number[] {
  const raw = input.trim();
  if (!raw) return Array.from({ length: pageCount }, (_, i) => i);
  const tokens = raw.split(/[,，\s]+/).filter(Boolean);
  const out: number[] = [];
  const seen = new Set<number>();
  for (const token of tokens) {
    const m = token.match(/^(\d+)(?:-(\d+))?$/);
    if (!m) throw new Error("页面顺序格式无效，示例：3,1-2,5-4");
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    if (a < 1 || a > pageCount || b < 1 || b > pageCount) {
      throw new Error(`页码需在 1～${pageCount} 之间`);
    }
    const step = a <= b ? 1 : -1;
    for (let n = a; ; n += step) {
      if (!seen.has(n - 1)) {
        seen.add(n - 1);
        out.push(n - 1);
      }
      if (n === b) break;
    }
  }
  if (!out.length) throw new Error("至少保留 1 页");
  return out;
}

/** 按输入顺序保留页面（未列出的页即删除），可整体旋转 90/180/270 度。 */
export async function organizePdf(ctx: ProcessCtx): Promise<void> {
  const f = ctx.files[0]!;
  const src = await loadPdf(f.path);
  const indices = parsePageSequence(String(ctx.params.pages ?? ""), src.getPageCount());
  const rawRotate = Number(ctx.params.rotate || 0);
  const rotate = [0, 90, 180, 270].includes(rawRotate) ? rawRotate : 0;
  const out = await PDFDocument.create();
  const pages = await out.copyPages(src, indices);
  for (const page of pages) {
    if (rotate) {
      const angle = (((page.getRotation().angle + rotate) % 360) + 360) % 360;
      page.setRotation(degrees(angle));
    }
    out.addPage(page);
  }
  const { base } = splitBase(f.name);
  await fs.promises.writeFile(
    path.join(ctx.outputDir, `${base.slice(0, 70) || "document"}_页面重组.pdf`),
    await out.save()
  );
}

/**
 * PDF 转 PNG/JPG：逐页由 Ghostscript 渲染，限制 30 页与单页像素量。
 * 多页直接输出单张图片，避免在 2G 内存里把整套图片再压进 ZIP。
 */
export async function pdfToImages(ctx: ProcessCtx): Promise<void> {
  const f = ctx.files[0]!;
  const src = await loadPdf(f.path);
  const pageCount = src.getPageCount();
  if (pageCount < 1) throw new Error("PDF 无有效页面");
  if (pageCount > 30) throw new Error("单次最多转换 30 页，请先用「PDF 拆分」后再转图片");

  const format = String(ctx.params.format) === "jpg" ? "jpg" : "png";
  const dpi = [96, 150, 200].includes(Number(ctx.params.dpi)) ? Number(ctx.params.dpi) : 150;
  for (const page of src.getPages()) {
    const w = Math.round((page.getWidth() * dpi) / 72);
    const h = Math.round((page.getHeight() * dpi) / 72);
    if (w > 8000 || h > 8000 || w * h > 40_000_000) {
      throw new Error("PDF 单页尺寸过大，请降低清晰度或先拆分页面");
    }
  }

  const gs = resolveGhostscript();
  if (!gs) throw new Error("PDF 转图片组件未就绪");
  const rawPattern = path.join(ctx.outputDir, `page-%04d.${format}`).replace(/\\/g, "/");
  try {
    await runGhostscript(gs, [
      "-dSAFER",
      "-dBATCH",
      "-dNOPAUSE",
      "-dQUIET",
      `-sDEVICE=${format === "jpg" ? "jpeg" : "png16m"}`,
      `-r${dpi}`,
      "-dTextAlphaBits=4",
      "-dGraphicsAlphaBits=4",
      ...(format === "jpg" ? ["-dJPEGQ=88"] : []),
      `-sOutputFile=${rawPattern}`,
      f.path,
    ], { timeoutMs: 240000, label: "PDF 转图片" });

    const pattern = new RegExp(`^page-\\d{4}\\.${format}$`, "i");
    const generated = fs.readdirSync(ctx.outputDir).filter((name) => pattern.test(name)).sort();
    if (generated.length !== pageCount) {
      throw new Error(`PDF 转图片页数不一致（预期 ${pageCount} 页，实际 ${generated.length} 页）`);
    }
    for (const [i, name] of generated.entries()) {
      const from = path.join(ctx.outputDir, name);
      if (!fs.statSync(from).size) throw new Error(`第 ${i + 1} 页生成的图片为空`);
      const target = path.join(ctx.outputDir, `第${String(i + 1).padStart(3, "0")}页.${format}`);
      await fs.promises.rename(from, target);
    }
  } catch (e) {
    for (const name of fs.readdirSync(ctx.outputDir)) {
      if (/^page-\d{4}\./i.test(name)) {
        fs.rmSync(path.join(ctx.outputDir, name), { force: true });
      }
    }
    throw e;
  }
}
