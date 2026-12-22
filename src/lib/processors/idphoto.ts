import fs from "fs";
import path from "path";
import sharp from "sharp";
import { removeBackground, type Cutout } from "../ai/matting";
import { buildWatermarkSvg } from "../watermarkSvg";
import { lockedDir, pvDir } from "./preview";
import type { ProcessCtx } from "./index";

const SPECS: Record<string, { label: string; width: number; height: number }> = {
  "1inch": { label: "一寸", width: 295, height: 413 },
  "2inch": { label: "二寸", width: 413, height: 579 },
  s2inch: { label: "小二寸", width: 413, height: 531 },
};

const BG_COLORS: Record<string, { hex: string; label: string }> = {
  white: { hex: "#ffffff", label: "白底" },
  blue: { hex: "#438edb", label: "蓝底" },
  red: { hex: "#e8281e", label: "红底" },
};

function resolveSpecs(params: ProcessCtx["params"]) {
  const specKey = String(params.spec);
  if (specKey === "custom") {
    const width = Math.min(2000, Math.max(80, Math.round(Number(params.customW) || 295)));
    const height = Math.min(2000, Math.max(80, Math.round(Number(params.customH) || 413)));
    return [{ id: "custom", label: "自定义", width, height }];
  }
  const specIds = specKey === "all" ? Object.keys(SPECS) : [SPECS[specKey] ? specKey : "1inch"];
  return specIds.map((id) => ({ id, ...SPECS[id]! }));
}

async function jpegWithinKB(input: Buffer, background: string, min: number, max: number) {
  const encode = (quality: number) => sharp(input).flatten({ background })
    .jpeg({ quality, mozjpeg: true }).toBuffer();
  const upper = max ? max * 1024 : Infinity;
  const first = await encode(95);
  if (first.length >= min * 1024 && first.length <= upper) return first;
  let low = first.length < min * 1024 ? 96 : 28;
  let high = low === 96 ? 100 : 94;
  let best: Buffer | undefined;
  while (low <= high) {
    const quality = Math.floor((low + high) / 2);
    const buf = await encode(quality);
    if (buf.length > upper) high = quality - 1;
    else {
      if (buf.length >= min * 1024) best = buf;
      low = quality + 1;
    }
  }
  if (!best) throw new Error("保持像素时无法满足 KB 区间，请降低下限、提高上限或调整规格");
  return best;
}

/** 证件照制作：AI 抠图 → 按规格构图 → 换底色 → 可选六寸排版；可一次出多规格/多底色 */
export async function makeIdPhoto(ctx: ProcessCtx): Promise<void> {
  const specs = resolveSpecs(ctx.params);
  const bgKey = String(ctx.params.bg);
  const bgIds = bgKey === "all" ? Object.keys(BG_COLORS) : [BG_COLORS[bgKey] ? bgKey : "white"];
  const layout = String(ctx.params.layout) !== "off";
  const targetKB = Math.max(0, Math.round(Number(ctx.params.targetKB) || 0));
  const minKB = Number(ctx.params.minKB ?? 0);
  const personHeight = Math.min(90, Math.max(50, Math.round(Number(ctx.params.personHeight) || 72)));
  const offsetX = Math.min(30, Math.max(-30, Math.round(Number(ctx.params.offsetX) || 0)));
  const offsetY = Math.min(30, Math.max(-30, Math.round(Number(ctx.params.offsetY) || 0)));
  const input = await fs.promises.readFile(ctx.files[0]!.path);

  const cut = await removeBackground(input);
  const detectedBox = cut.bbox;
  if (!detectedBox) throw new Error("未检测到人物主体，请换一张清晰的正面照片");
  const boxed = { ...cut, bbox: resolveSubjectBox(cut, detectedBox, ctx.params) };

  const lock = lockedDir(ctx.outputDir);
  fs.mkdirSync(lock, { recursive: true });

  const photos: Buffer[] = [];
  const sheets: Buffer[] = [];
  const checks: string[] = ["证件照规格检查（请再按报名系统要求人工核对）", ""];
  const layoutBgId = bgIds.includes("white") ? "white" : bgIds[0]!;

  for (const spec of specs) {
    const cropped = await cropToSpec(boxed, spec, { personHeight, offsetX, offsetY });
    for (const bid of bgIds) {
      const bg = BG_COLORS[bid]!;
      const photo = await jpegWithinKB(cropped, bg.hex, minKB, targetKB);
      const meta = await sharp(photo).metadata();
      if (meta.width !== spec.width || meta.height !== spec.height || meta.format !== "jpeg") {
        throw new Error("证件照格式或像素与所选规格不一致");
      }
      const multiBg = bgIds.length > 1;
      const name = multiBg
        ? `证件照_${spec.label}_${bg.label}_${spec.width}x${spec.height}.jpg`
        : `证件照_${spec.label}_${spec.width}x${spec.height}.jpg`;
      fs.writeFileSync(path.join(lock, name), photo);
      photos.push(photo);
      checks.push(
        `${name}`,
        `  像素 ${meta.width}×${meta.height} ${meta.width === spec.width && meta.height === spec.height ? "符合" : "不符"}`,
        `  格式 JPG`,
        `  大小 ${(photo.length / 1024).toFixed(2)} KB${minKB || targetKB ? `（${minKB}～${targetKB || "不限"} KB，符合）` : ""}`,
        `  底色 ${bg.label}`,
        ""
      );

      if (layout && bid === layoutBgId) {
        const sheet = await makeLayoutSheet(photo, spec.width, spec.height);
        const sheetName = multiBg
          ? `证件照_${spec.label}_${bg.label}_六寸排版.jpg`
          : `证件照_${spec.label}_六寸排版.jpg`;
        fs.writeFileSync(path.join(lock, sheetName), sheet);
        sheets.push(sheet);
      }
    }
  }
  fs.writeFileSync(path.join(ctx.outputDir, "规格检查.txt"), checks.join("\n"), "utf8");

  const previewSrc = [...photos, ...sheets].slice(0, 9);
  const smalls = await Promise.all(previewSrc.map((p) => smallImage(p, photos.length > 3 ? 240 : 360)));
  const grid = await composeGrid(smalls, 3);
  const pvPath = pvDir(ctx.outputDir);
  fs.mkdirSync(pvPath, { recursive: true });
  fs.writeFileSync(path.join(pvPath, "preview.jpg"), grid);

  const freeBuf = await watermarkRow(grid, "EasyBox · 解锁下载无水印");
  fs.writeFileSync(path.join(ctx.outputDir, "证件照_免费下载_带水印.jpg"), freeBuf);
}

function clampBoxValue(value: number, max: number): number {
  return Math.max(0, Math.min(max, Math.round(value)));
}

/** 浏览器 FaceDetector 可用时传入归一化人脸框；未传时回退到 u2net 主体包围盒。 */
function resolveSubjectBox(
  cut: Pick<Cutout, "width" | "height">,
  fallback: NonNullable<Cutout["bbox"]>,
  params: ProcessCtx["params"]
): NonNullable<Cutout["bbox"]> {
  const fx = Number(params.faceX);
  const fy = Number(params.faceY);
  const fw = Number(params.faceW);
  const fh = Number(params.faceH);
  if (![fx, fy, fw, fh].every(Number.isFinite) || fx < 0 || fy < 0 || fx > 1 || fy > 1 ||
      fw < 0.02 || fh < 0.02 || fw > 1 || fh > 1 || fx + fw > 1.02 || fy + fh > 1.02) {
    return fallback;
  }
  const left = fx * cut.width;
  const top = fy * cut.height;
  const right = (fx + fw) * cut.width;
  const bottom = (fy + fh) * cut.height;
  const faceW = right - left;
  const faceH = bottom - top;
  const centerX = (left + right) / 2;
  const personTop = Math.max(0, top - faceH * 0.6);
  const personBottom = Math.min(cut.height - 1, bottom + faceH * 3.4);
  const halfW = Math.max(faceW * 1.6, (personBottom - personTop) * 0.34);
  return {
    x0: clampBoxValue(centerX - halfW, cut.width - 1),
    x1: clampBoxValue(centerX + halfW, cut.width - 1),
    y0: clampBoxValue(personTop, cut.height - 1),
    y1: Math.max(clampBoxValue(personTop + 1, cut.height - 1), clampBoxValue(personBottom, cut.height - 1)),
  };
}

/** 构图：头顶留 10%、人高占画面约 72%，按规格宽高比取景；保留透明通道以便换底色 */
async function cropToSpec(
  cut: Cutout & { bbox: NonNullable<Cutout["bbox"]> },
  spec: { width: number; height: number },
  tune: { personHeight: number; offsetX: number; offsetY: number }
): Promise<Buffer> {
  const { x0, y0, x1, y1 } = cut.bbox;
  const personH = y1 - y0 + 1;
  const aspect = spec.width / spec.height;
  let cropH = personH / (tune.personHeight / 100);
  let cropW = cropH * aspect;
  if (cropW > cut.width) {
    cropW = cut.width;
    cropH = cropW / aspect;
  }
  const cx = (x0 + x1 + 1) / 2 + (tune.offsetX / 100) * cropW;
  let left = Math.round(cx - cropW / 2);
  let top = Math.round(y0 - cropH * 0.1 + (tune.offsetY / 100) * cropH);
  left = Math.max(0, Math.min(left, cut.width - Math.round(cropW)));
  top = Math.max(0, Math.min(top, cut.height - Math.round(cropH)));
  const cw = Math.max(1, Math.min(Math.round(cropW), cut.width - left));
  const ch = Math.max(1, Math.min(Math.round(cropH), cut.height - top));
  return sharp(cut.png)
    .extract({ left, top, width: cw, height: ch })
    .resize(spec.width, spec.height, { fit: "contain", background: "#00000000" })
    .png()
    .toBuffer();
}

async function smallImage(buffer: Buffer, height: number): Promise<Buffer> {
  return sharp(buffer).rotate().resize({ height, withoutEnlargement: true }).jpeg({ quality: 85, mozjpeg: true }).toBuffer();
}

async function composeGrid(buffers: Buffer[], cols = 3, gap = 16): Promise<Buffer> {
  if (buffers.length <= cols) return composeRow(buffers, gap);
  const rows: Buffer[][] = [];
  for (let i = 0; i < buffers.length; i += cols) rows.push(buffers.slice(i, i + cols));
  const rowBufs = await Promise.all(rows.map((r) => composeRow(r, gap)));
  const metas = await Promise.all(rowBufs.map((b) => sharp(b).metadata()));
  const canvasW = Math.max(...metas.map((m) => m.width ?? 0));
  const canvasH = metas.reduce((s, m) => s + (m.height ?? 0), 0) + gap * (rowBufs.length - 1);
  const parts: sharp.OverlayOptions[] = [];
  let top = 0;
  for (const [i, b] of rowBufs.entries()) {
    parts.push({ input: b, top, left: Math.round((canvasW - (metas[i]!.width ?? 0)) / 2) });
    top += (metas[i]!.height ?? 0) + gap;
  }
  return sharp({ create: { width: canvasW, height: canvasH, channels: 3, background: "#ffffff" } })
    .composite(parts)
    .jpeg({ quality: 85, mozjpeg: true })
    .toBuffer();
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
  if (!count) throw new Error("照片超出六寸排版范围，请关闭排版");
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
