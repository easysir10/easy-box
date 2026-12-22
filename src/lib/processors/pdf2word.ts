import fs from "fs";
import path from "path";
import { splitBase } from "../files";
import type { ProcessCtx } from "./index";

type TextItem = { str: string; transform: number[] };

/** PDF 转 Word（文字层提取版）：pdfjs 按页提取文本行 → docx 生成可编辑文档；无文字层的扫描件明确报错 */
export async function convertPdfToWord(ctx: ProcessCtx): Promise<void> {
  const f = ctx.files[0]!;
  const buf = await fs.promises.readFile(f.path);

  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const pdf = await pdfjs.getDocument({
    data: new Uint8Array(buf),
    isEvalSupported: false,
    useSystemFonts: false,
  }).promise;

  const paragraphs: string[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const items = content.items as TextItem[];
    if (items.length === 0) continue;

    // 按 y 坐标聚合成行，行内按 x 排序拼接
    const rows = new Map<number, TextItem[]>();
    for (const item of items) {
      if (!item.str.trim()) continue;
      const y = Math.round(item.transform[5]! / 4) * 4;
      const row = rows.get(y) ?? [];
      row.push(item);
      rows.set(y, row);
    }
    const ys = [...rows.keys()].sort((a, b) => b - a);
    for (const y of ys) {
      const line = rows
        .get(y)!
        .sort((a, b) => a.transform[4]! - b.transform[4]!)
        .map((item) => item.str)
        .join("")
        .replace(/\s+/g, " ")
        .trim();
      if (line) paragraphs.push(line);
    }
    if (i < pdf.numPages) paragraphs.push("");
  }

  if (!paragraphs.some((l) => l.trim())) {
    throw new Error("该 PDF 没有文字层（可能是扫描件/图片型 PDF），请改用「图片文字识别」工具");
  }

  const { Document, Packer, Paragraph, TextRun } = await import("docx");
  const doc = new Document({
    sections: [{ properties: {}, children: paragraphs.map((line) => new Paragraph({ children: [new TextRun(line || " ")] })) }],
  });
  const out = await Packer.toBuffer(doc);

  const base = splitBase(f.name).base.replace(/^\d+_/, "") || "document";
  fs.writeFileSync(path.join(ctx.outputDir, `${base}_转Word.docx`), out);
}
