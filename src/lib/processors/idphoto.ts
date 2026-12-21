import fs from "fs";
import path from "path";
import sharp from "sharp";
import { removeBackground } from "../ai/matting";
import { buildWatermarkSvg } from "../watermarkSvg";
import { lockedDir, pvDir } from "./preview";
import type { ProcessCtx } from "./index";

const SPECS: Record<string, { label: string; width: number; height: number }> = {
  "1inch": { label: "一寸", width: 295, height: 413 },
  "2inch": { label: "二寸", width: 413, height: 579 },
  s2inch: { label: "小二寸", width: 413, height: 531 },
};

const BG_COLORS: Record<string, string> = {
  white: "#ffffff",
  blue: "#438edb",
  red: "#e8281e",
};

/** 证件照制作：AI 抠图 → 按规格构图 → 换底色 → 可选六寸排版；高清放锁定目录，预览免费 */
export async function makeIdPhoto(ctx: ProcessCtx): Promise<void> {
  const spec = SPECS[String(ctx.params.spec)] ?? SPECS["1inch"]!;
  const bg = BG_COLORS[String(ctx.params.bg)] ?? BG_COLORS.white!;
  const layout = String(ctx.params.layout) !== "off";
  const input = await fs.promises.readFile(ctx.files[0]!.path);

  const cut = await removeBackground(input);
  if (!cut.bbox) throw new Error("未检测到人物主体，请换一张清晰的正面照片");
  const { x0, y0, x1, y1 } = cut.bbox;

  // 构图：头顶留 10%、人高占画面约 72%，按规格宽高比取景；取景框超宽时贴边
  const personH = y1 - y0 + 1;
  const aspect = spec.width / spec.height;
  let cropH = personH / 0.72;
  let cropW = cropH * aspect;
  if (cropW > cut.width) {
    cropW = cut.width;
    cropH = cropW / aspect;
  }
  const cx = (x0 + x1 + 1) / 2;
  let left = Math.round(cx - cropW / 2);
  let top = Math.round(y0 - cropH * 0.1);
  left = Math.max(0, Math.min(left, cut.width - Math.round(cropW)));
  top = Math.max(0, Math.min(top, cut.height - Math.round(cropH)));
  const cw = Math.min(Math.round(cropW), cut.width - left);
  const ch = Math.min(Math.round(cropH), cut.height - top);

  const photo = await sharp(cut.png)
    .extract({ left, top, width: cw, height: ch })
    .resize(spec.width, spec.height, { fit: "fill" })
    .flatten({ background: bg })
    .jpeg({ quality: 95, mozjpeg: true })
    .toBuffer();

  const lock = lockedDir(ctx.outputDir);
  fs.mkdirSync(lock, { recursive: true });
  const photoName = `证件照_${spec.label}_${spec.width}x${spec.height}.jpg`;
  fs.writeFileSync(path.join(lock, photoName), photo);

  const sheet = layout ? await makeLayoutSheet(photo, spec.width, spec.height) : null;
  if (sheet) fs.writeFileSync(path.join(lock, `证件照_${spec.label}_六寸排版.jpg`), sheet);

  // 页面内展示：无水印低分辨率拼图（_pv 目录，仅预览接口按登录者提供，不进下载列表）
  const smalls: Buffer[] = [await smallImage(photo, 460)];
  if (sheet) smalls.push(await smallImage(sheet, 460));
  const rowBuf = await composeRow(smalls);
  const pvPath = pvDir(ctx.outputDir);
  fs.mkdirSync(pvPath, { recursive: true });
  fs.writeFileSync(path.join(pvPath, "preview.jpg"), rowBuf);

  // 免费下载：带水印版；_locked 里的高清件解锁后才可下载且不带水印
  const freeBuf = await watermarkRow(rowBuf, "EasyBox · 解锁下载无水印");
  fs.writeFileSync(path.join(ctx.outputDir, "证件照_免费下载_带水印.jpg"), freeBuf);
}

async function smallImage(buffer: Buffer, height: number): Promise<Buffer> {
  return sharp(buffer).rotate().resize({ height, withoutEnlargement: true }).jpeg({ quality: 85, mozjpeg: true }).toBuffer();
}

/** 多张小图横向并排（白底画布，垂直居中） */
async function composeRow(buffers: Buffer[], gap = 16): Promise<Buffer> {
  const metas = await Promise.all(buffers.map((b) => sharp(b).metadata()));
  const hs = metas.map((m) => m.height ?? 0);
  const ws = metas.map((m) => m.width ?? 0);
  const canvasH = Math.max(...hs);
  const canvasW = ws.reduce((s, w) => s + w, 0) + gap * (buffers.length - 1);
  const parts: sharp.OverlayOptions[] = [];
  let offset = 0;
  for (const [i, b] of buffers.entries()) {
    parts.push({ input: b, top: Math.round((canvasH - hs[i]!) / 2), left: offset });
    offset += ws[i]! + gap;
  }
  return sharp({ create: { width: canvasW, height: canvasH, channels: 3, background: "#ffffff" } })
    .composite(parts)
    .jpeg({ quality: 85, mozjpeg: true })
    .toBuffer();
}

async function watermarkRow(buffer: Buffer, text: string): Promise<Buffer> {
  const meta = await sharp(buffer).metadata();
  const wm = buildWatermarkSvg(meta.width ?? 320, meta.height ?? 240, {
    text,
    position: "tile",
    opacity: 0.55,
    fontSize: 22,
    fill: "#0f172a",
  });
  return sharp(buffer)
    .composite([{ input: Buffer.from(wm.svg), gravity: wm.gravity }])
    .jpeg({ quality: 85, mozjpeg: true })
    .toBuffer();
}

/** 六寸排版照（1800×1200 @300dpi）：白底留边，按规格自动排满 */
async function makeLayoutSheet(photo: Buffer, pw: number, ph: number): Promise<Buffer> {
  const W = 1800;
  const H = 1200;
  const margin = 60;
  const gap = 24;
  const cols = Math.floor((W - margin * 2 + gap) / (pw + gap));
  const rows = Math.floor((H - margin * 2 + gap) / (ph + gap));
  const count = Math.min(cols * rows, 30);
  const parts: sharp.OverlayOptions[] = [];
  for (let i = 0; i < count; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const rowItems = Math.min(cols, count - r * cols);
    const rowWidth = rowItems * pw + (rowItems - 1) * gap;
    parts.push({
      input: photo,
      left: Math.round((W - rowWidth) / 2 + c * (pw + gap)),
      top: Math.round((H - rows * ph - (rows - 1) * gap) / 2 + r * (ph + gap)),
    });
  }
  return sharp({ create: { width: W, height: H, channels: 3, background: "#ffffff" } })
    .composite(parts)
    .jpeg({ quality: 95, mozjpeg: true })
    .toBuffer();
}
