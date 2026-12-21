// 下载 AI 工具所需模型：u2net（证件照/AI 抠图）+ tesseract 语言包（OCR）
// 用法：npm run download:models；Docker 构建时自动执行
import fs from "fs";
import path from "path";
import { Readable } from "node:stream";

const MODELS_DIR = path.join(process.cwd(), "models");
const TESSDATA_DIR = path.join(MODELS_DIR, "tessdata");

const FILES = [
  {
    url: "https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2net.onnx",
    out: path.join(MODELS_DIR, "u2net.onnx"),
  },
  {
    url: "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/main/chi_sim.traineddata",
    out: path.join(TESSDATA_DIR, "chi_sim.traineddata"),
  },
  {
    url: "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/main/eng.traineddata",
    out: path.join(TESSDATA_DIR, "eng.traineddata"),
  },
  {
    // whisper 语音识别模型（视频转字幕）：HuggingFace 直连 + 国内镜像双源，约 466MB
    urls: [
      "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin",
      "https://hf-mirror.com/ggerganov/whisper.cpp/resolve/main/ggml-small.bin",
    ],
    out: path.join(MODELS_DIR, "ggml-small.bin"),
  },
];

async function downloadOne(url, out) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  console.log(`下载 ${url}`);
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok || !res.body) {
    throw new Error(`下载失败：HTTP ${res.status} ${url}`);
  }
  const tmp = `${out}.part`;
  const file = fs.createWriteStream(tmp);
  await new Promise((resolve, reject) => {
    Readable.fromWeb(res.body)
      .pipe(file)
      .on("error", reject)
      .on("finish", resolve);
  });
  fs.renameSync(tmp, out);
  console.log(`完成：${out}（${(fs.statSync(out).size / 1024 / 1024).toFixed(1)} MB）`);
}

async function download(urls, out) {
  if (fs.existsSync(out) && fs.statSync(out).size > 0) {
    console.log(`已存在，跳过：${out}`);
    return;
  }
  const list = Array.isArray(urls) ? urls : [urls];
  let lastErr;
  for (const url of list) {
    try {
      await downloadOne(url, out);
      return;
    } catch (e) {
      lastErr = e;
      console.error(`[warn] 源失败，尝试下一个：${e.message}`);
    }
  }
  throw lastErr;
}

for (const f of FILES) {
  await download(f.urls ?? f.url, f.out).catch((e) => {
    console.error(`[warn] ${e.message}`);
    console.error("[warn] 对应 AI 工具将提示模型未就绪，请在服务器重试 npm run download:models");
    process.exitCode = 1;
  });
}
if (process.exitCode !== 1) console.log("模型全部就绪");
