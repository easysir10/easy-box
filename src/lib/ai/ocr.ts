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
  workerPromise = createWorker(lang, 1, { langPath: TESSDATA_DIR });
  workerPromise.catch(() => {
    workerPromise = null;
  });
  return workerPromise;
}

/** 识别单张图片（lang：chi_sim+eng / eng），返回按行去空白后的文本 */
export async function recognizeImage(filePath: string, lang: string): Promise<string> {
  const worker = await getWorker(lang);
  const { data } = await worker.recognize(filePath);
  return (data.text ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join("\n");
}
