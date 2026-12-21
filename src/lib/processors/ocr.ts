import fs from "fs";
import path from "path";
import { recognizePage, type OcrWord } from "../ai/ocr";
import { writeXlsx } from "../xlsx";
import { lockedDir } from "./preview";
import type { ProcessCtx } from "./index";

/** OCR：多图按顺序识别合并；全文 TXT + Excel 放锁定目录，第一张的文本免费预览 */
export async function runOcr(ctx: ProcessCtx): Promise<void> {
  const lang = String(ctx.params.lang) === "en" ? "eng" : "chi_sim+eng";
  const pages: { title: string; text: string; grid: string[][] }[] = [];
  for (const [i, f] of ctx.files.entries()) {
    const { text, words } = await recognizePage(f.path, lang);
    const body = text || "（未识别到文字）";
    pages.push({
      title: `第${i + 1}张`,
      text: `【第 ${i + 1} 张】\n${body}`,
      grid: wordsToGrid(words),
    });
  }
  const full = pages.map((p) => p.text).join("\n\n");
  if (!pages.some((p) => !p.text.endsWith("（未识别到文字）"))) {
    throw new Error("未识别到文字，请确认图片清晰且包含印刷体文字");
  }

  const lock = lockedDir(ctx.outputDir);
  fs.mkdirSync(lock, { recursive: true });
  fs.writeFileSync(path.join(lock, "识别结果.txt"), full, "utf8");

  const sheets = pages.map((p) => ({
    name: p.title,
    rows: p.grid.length ? p.grid : p.text.split("\n").map((line) => [line]),
  }));
  await writeXlsx(path.join(lock, "识别结果.xlsx"), sheets);

  const firstPage = pages[0]!.text;
  const preview =
    pages.length > 1
      ? `${firstPage}\n\n……（共 ${pages.length} 张图片的识别内容，解锁后下载完整 TXT 与 Excel）`
      : `${firstPage}\n\n……（解锁后下载 TXT 与 Excel）`;
  fs.writeFileSync(path.join(ctx.outputDir, "识别结果_预览.txt"), preview, "utf8");
}

/** 按 y 聚合成行，行内按水平空隙切列，尽量还原表格；纯段落则每行一列 */
function wordsToGrid(words: OcrWord[]): string[][] {
  if (words.length === 0) return [];
  const heights = words.map((w) => w.y1 - w.y0).sort((a, b) => a - b);
  const medianH = heights[Math.floor(heights.length / 2)] || 16;
  const yTol = Math.max(6, medianH * 0.5);
  const widths = words.map((w) => w.x1 - w.x0).sort((a, b) => a - b);
  const medianW = widths[Math.floor(widths.length / 2)] || 20;
  const gapTol = Math.max(12, medianW * 0.9);

  const sorted = [...words].sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
  const rows: OcrWord[][] = [];
  for (const w of sorted) {
    const last = rows[rows.length - 1];
    if (!last) {
      rows.push([w]);
      continue;
    }
    const lastY = last.reduce((s, x) => s + x.y0, 0) / last.length;
    if (Math.abs(w.y0 - lastY) <= yTol) last.push(w);
    else rows.push([w]);
  }

  const splitRow = (row: OcrWord[]): string[] => {
    const ordered = [...row].sort((a, b) => a.x0 - b.x0);
    const cells: string[] = [];
    let buf: string[] = [];
    let lastX1 = -Infinity;
    for (const w of ordered) {
      if (buf.length && w.x0 - lastX1 > gapTol) {
        cells.push(buf.join(""));
        buf = [w.text];
      } else {
        buf.push(w.text);
      }
      lastX1 = w.x1;
    }
    if (buf.length) cells.push(buf.join(""));
    return cells;
  };

  const grid = rows.map(splitRow);
  const maxCols = Math.max(1, ...grid.map((r) => r.length));
  return grid.map((r) => {
    const padded = [...r];
    while (padded.length < maxCols) padded.push("");
    return padded;
  });
}
