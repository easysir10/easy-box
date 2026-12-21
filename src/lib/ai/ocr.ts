import fs from "fs";
import path from "path";
import { createWorker, type Worker } from "tesseract.js";

const TESSDATA_DIR = process.env.OCR_TESSDATA_PATH || path.join(process.cwd(), "models", "tessdata");

export function tessdataAvailable(): boolean {
  return (
    fs.existsSync(path.join(TESSDATA_DIR, "chi_sim.traineddata")) &&
    fs.existsSync(path.join(TESSDATA_DIR, "eng.traineddata"))
  );
}

let workerPromise: Promise<Worker> | null = null;
let workerLang = "";

async function getWorker(lang: string): Promise<Worker> {
  if (workerPromise && workerLang === lang) return workerPromise;
  if (!tessdataAvailable()) {
    throw new Error("OCR 语言包未就绪：请在服务器上执行 npm run download:models 下载后重试");
  }
  workerLang = lang;
  // 下载脚本保存未压缩的 .traineddata；语言加载错误也要结束任务，不能卡住队列。
  const pending = new Promise<Worker>((resolve, reject) => {
    createWorker(lang, 1, {
      langPath: TESSDATA_DIR,
      gzip: false,
      cacheMethod: "none",
      errorHandler: (e) => reject(new Error(String(e))),
    }).then(resolve, reject);
  });
  workerPromise = pending;
  pending.catch(() => {
    if (workerPromise === pending) workerPromise = null;
  });
  return pending;
}

export type OcrWord = { text: string; x0: number; y0: number; x1: number; y1: number };

export type OcrPage = { text: string; words: OcrWord[] };

/** 识别单张图片（lang：chi_sim+eng / eng），附带词级坐标供表格重建 */
export async function recognizePage(filePath: string, lang: string): Promise<OcrPage> {
  const worker = await getWorker(lang);
  const { data } = await worker.recognize(filePath, {}, { text: true, blocks: true });
  const text = (data.text ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join("\n");
  const words: OcrWord[] = [];
  for (const block of data.blocks ?? []) {
    for (const para of block.paragraphs ?? []) {
      for (const line of para.lines ?? []) {
        for (const w of line.words ?? []) {
          if (w.confidence >= 40 && w.text.trim()) {
            words.push({
              text: w.text.trim(),
              x0: w.bbox.x0,
              y0: w.bbox.y0,
              x1: w.bbox.x1,
              y1: w.bbox.y1,
            });
          }
        }
      }
    }
  }
  return { text, words };
}

/** 识别单张图片，只返回文本 */
export async function recognizeImage(filePath: string, lang: string): Promise<string> {
  return (await recognizePage(filePath, lang)).text;
}
