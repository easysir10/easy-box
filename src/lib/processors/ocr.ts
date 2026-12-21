import fs from "fs";
import path from "path";
import { recognizeImage } from "../ai/ocr";
import { lockedDir } from "./preview";
import type { ProcessCtx } from "./index";

/** OCR：多图按顺序识别合并；全文放锁定目录，第一张的文本免费预览 */
export async function runOcr(ctx: ProcessCtx): Promise<void> {
  const lang = String(ctx.params.lang) === "en" ? "eng" : "chi_sim+eng";
  const pages: string[] = [];
  for (const [i, f] of ctx.files.entries()) {
    const text = await recognizeImage(f.path, lang);
    pages.push(`【第 ${i + 1} 张】\n${text || "（未识别到文字）"}`);
  }
  const full = pages.join("\n\n");
  if (!pages.some((p) => !p.endsWith("（未识别到文字）"))) {
    throw new Error("未识别到文字，请确认图片清晰且包含印刷体文字");
  }

  const lock = lockedDir(ctx.outputDir);
  fs.mkdirSync(lock, { recursive: true });
  fs.writeFileSync(path.join(lock, "识别结果.txt"), full, "utf8");

  const firstPage = pages[0]!;
  const preview =
    pages.length > 1
      ? `${firstPage}\n\n……（共 ${pages.length} 张图片的识别内容，解锁后下载完整 TXT）`
      : firstPage;
  fs.writeFileSync(path.join(ctx.outputDir, "识别结果_预览.txt"), preview, "utf8");
}
