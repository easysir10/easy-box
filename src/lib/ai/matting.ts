import fs from "fs";
import path from "path";
import { InferenceSession, Tensor } from "onnxruntime-node";
import sharp from "sharp";

const MODEL_PATH = process.env.REMBG_MODEL_PATH || path.join(process.cwd(), "models", "u2net.onnx");

export function mattingModelPath(): string {
  return MODEL_PATH;
}

export function mattingModelAvailable(): boolean {
  return fs.existsSync(MODEL_PATH);
}

let sessionPromise: Promise<InferenceSession> | null = null;

async function getSession(): Promise<InferenceSession> {
  if (!sessionPromise) {
    if (!mattingModelAvailable()) {
      throw new Error("AI 模型未就绪：请在服务器上执行 npm run download:models 下载 u2net 模型后重试");
    }
    sessionPromise = InferenceSession.create(MODEL_PATH, { graphOptimizationLevel: "all" });
    sessionPromise.catch(() => {
      sessionPromise = null;
    });
  }
  return sessionPromise;
}

export type Cutout = {
  /** 带透明通道的全尺寸 PNG */
  png: Buffer;
  width: number;
  height: number;
  /** 全尺寸单通道 alpha（供证件照取人物范围） */
  alpha: Buffer;
  /** 人物包围盒（像素阈值扫描），未检测到主体为 null */
  bbox: { x0: number; y0: number; x1: number; y1: number } | null;
};

/** u2net 输入 320×320，均值方差与 rembg 官方实现一致 */
const INPUT_SIZE = 320;
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

/** 去背景（rembg u2net 的 Node 移植）：预处理归一化 → 推理 → min-max 归一 → alpha 回原尺寸 */
export async function removeBackground(input: Buffer, bboxThreshold = 30): Promise<Cutout> {
  const session = await getSession();
  const base = await sharp(input).rotate().toBuffer({ resolveWithObject: true });
  const width = base.info.width;
  const height = base.info.height;
  if (!width || !height) throw new Error("无法读取图片尺寸");

  const px = INPUT_SIZE * INPUT_SIZE;
  const small = await sharp(base.data)
    .resize(INPUT_SIZE, INPUT_SIZE, { fit: "fill" })
    .removeAlpha()
    .raw()
    .toBuffer();
  const data = new Float32Array(3 * px);
  for (let i = 0; i < px; i++) {
    data[i] = (small[i * 3]! / 255 - MEAN[0]!) / STD[0]!;
    data[px + i] = (small[i * 3 + 1]! / 255 - MEAN[1]!) / STD[1]!;
    data[2 * px + i] = (small[i * 3 + 2]! / 255 - MEAN[2]!) / STD[2]!;
  }
  const inputName = session.inputNames[0]!;
  const results = await session.run({
    [inputName]: new Tensor("float32", data, [1, 3, INPUT_SIZE, INPUT_SIZE]),
  });
  const mask = results[session.outputNames[0]!]!.data as Float32Array;

  let ma = -Infinity;
  let mi = Infinity;
  for (let i = 0; i < px; i++) {
    const v = mask[i]!;
    if (v > ma) ma = v;
    if (v < mi) mi = v;
  }
  const span = ma - mi || 1;
  const maskBuf = Buffer.alloc(px);
  for (let i = 0; i < px; i++) {
    maskBuf[i] = Math.round(((mask[i]! - mi) / span) * 255);
  }

  // 注意：sharp 的 raw() 输出默认会把灰度图扩成 3 通道，必须 toColourspace("b-w") 强制单通道，
  // 否则下方按 1 通道 stride 的 bbox 扫描与 joinChannel 都会拿到错误数据
  const alphaUp = await sharp(maskBuf, { raw: { width: INPUT_SIZE, height: INPUT_SIZE, channels: 1 } })
    .resize(width, height, { fit: "fill" })
    .toColourspace("b-w")
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (alphaUp.info.channels !== 1 || alphaUp.data.length !== width * height) {
    throw new Error("抠图 alpha 通道异常，请重试");
  }
  const alpha = alphaUp.data;

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (alpha[row + x]! > bboxThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  const bbox = maxX < 0 ? null : { x0: minX, y0: minY, x1: maxX, y1: maxY };

  const rgb = await sharp(base.data).removeAlpha().raw().toBuffer();
  const png = await sharp(rgb, { raw: { width, height, channels: 3 } })
    .joinChannel(alpha, { raw: { width, height, channels: 1 } })
    .png({ compressionLevel: 9 })
    .toBuffer();

  return { png, width, height, alpha, bbox };
}
