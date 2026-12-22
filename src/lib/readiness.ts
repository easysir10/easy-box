import fs from "node:fs";
import path from "node:path";
import { mattingModelAvailable } from "./ai/matting";
import { tessdataAvailable } from "./ai/ocr";
import { whisperReady } from "./ai/whisper";
import { FFMPEG } from "./processors/ffmpeg";
import { resolveSoffice } from "./processors/office";
import { resolveGhostscript } from "./processors/pdfcompress";

function executable(bin: string) {
  const dirs = path.dirname(bin) === "." ? (process.env.PATH ?? "").split(path.delimiter) : [""];
  const suffix = process.platform === "win32" && !path.extname(bin) ? ".exe" : "";
  return dirs.some((dir) => {
    const file = path.resolve(dir, bin + suffix);
    try {
      fs.accessSync(file, fs.constants.X_OK);
      return fs.statSync(file).isFile();
    } catch {
      return false;
    }
  });
}

// 轻量检查不加载模型、不启动转换进程，不表示推理或转换一定成功。
export function dependencies() {
  const whisper = whisperReady();
  return {
    FFmpeg: executable(FFMPEG),
    LibreOffice: executable(resolveSoffice()),
    Ghostscript: !!resolveGhostscript(),
    "抠图模型": mattingModelAvailable(),
    "OCR 语言包": tessdataAvailable(),
    "Whisper 程序": !!whisper.bin && executable(whisper.bin),
    "Whisper 模型": whisper.model,
  };
}

export function missingDependencies(id: string, category: string) {
  const checks = dependencies();
  const required: (keyof typeof checks)[] = [];
  if (category === "media") required.push("FFmpeg");
  if (id === "video-subtitle") required.push("FFmpeg", "Whisper 程序", "Whisper 模型");
  if (id === "office2pdf") required.push("LibreOffice");
  if (id === "image-matting" || id === "idphoto") required.push("抠图模型");
  if (id === "ocr") required.push("OCR 语言包");
  if (id === "pdf-compress" || id === "pdf-to-images") required.push("Ghostscript");
  return [...new Set(required)].filter((key) => !checks[key]);
}
