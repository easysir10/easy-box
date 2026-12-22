import { execFile } from "child_process";
import fs from "fs";
import path from "path";

const BIN_CANDIDATES = [
  process.env.WHISPER_PATH,
  path.join(process.cwd(), "bin", "whisper-cli"),
  path.join(process.cwd(), "models", "whisper-cli"),
  "/app/bin/whisper-cli",
  "whisper-cli",
];

const MODEL_PATH = process.env.WHISPER_MODEL || path.join(process.cwd(), "models", "ggml-small.bin");

export function whisperModelPath(): string {
  return MODEL_PATH;
}

export function whisperReady(): { bin?: string; model: boolean } {
  const bin = BIN_CANDIDATES.find((c) => c && fs.existsSync(c));
  return { bin: bin || undefined, model: fs.existsSync(MODEL_PATH) };
}

function resolveBin(): string {
  const { bin, model } = whisperReady();
  if (bin && !model) {
    throw new Error("whisper 模型未就绪：请在服务器执行 npm run download:models 下载 ggml-small.bin 后重试");
  }
  if (!bin) {
    throw new Error("whisper 引擎未就绪：Docker 镜像已内置，其他部署方式需编译 whisper.cpp 并用 WHISPER_PATH 指定路径");
  }
  return bin;
}

/** 调 whisper-cli 转写 16kHz 单声道 WAV，输出 srt 与 txt（outDir/prefix.srt|.txt） */
export async function transcribe(
  wavPath: string,
  lang: string,
  outDir: string,
  prefix = "sub"
): Promise<{ srt: string; txt: string }> {
  const bin = resolveBin();
  const args = ["-m", MODEL_PATH, "-f", wavPath, "-osrt", "-otxt", "-of", path.join(outDir, prefix)];
  if (lang && lang !== "auto") args.push("-l", lang);
  await new Promise<void>((resolve, reject) => {
    execFile(
      bin,
      args,
      { timeout: 30 * 60_000, windowsHide: true, maxBuffer: 10 * 1024 * 1024 },
      (err, _stdout, stderr) => {
        if (!err) return resolve();
        reject(new Error(`语音识别失败：${(stderr || err.message).toString().slice(-300)}`));
      }
    );
  });
  const srtPath = path.join(outDir, `${prefix}.srt`);
  const txtPath = path.join(outDir, `${prefix}.txt`);
  const srt = fs.existsSync(srtPath) ? fs.readFileSync(srtPath, "utf8") : "";
  const txt = fs.existsSync(txtPath) ? fs.readFileSync(txtPath, "utf8") : "";
  return { srt, txt };
}
