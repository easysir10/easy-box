import fs from "fs";
import path from "path";
import { execFile } from "child_process";
import sharp from "sharp";
import { makeZip, splitBase } from "../files";
import type { ProcessCtx } from "./index";

sharp.cache(false);

type ColorKey = "white" | "black" | "red";
const COLORS: Record<ColorKey, string> = { white: "#ffffff", black: "#111111", red: "#e11d48" };

function xmlEscape(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
}

function textWidth(text: string, fontSize: number): number {
  let w = 0;
  for (const ch of text) {
    w += /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(ch) ? fontSize : fontSize * 0.55;
  }
  return w;
}

const FONT_FAMILY = "Noto Sans CJK SC, Microsoft YaHei, PingFang SC, sans-serif";

type Position = "tile" | "center" | "bottom-right" | "bottom-center" | "top-left";

function buildWatermark(
  imgW: number,
  imgH: number,
  opts: { text: string; position: Position; opacity: number; fontSize: number; fill: string }
): { input: Buffer; width: number; height: number; gravity?: "centre" | "south east" | "south" | "north west" } {
  const fill = opts.fill;
  if (opts.position === "tile") {
    const tw = Math.ceil(textWidth(opts.text, opts.fontSize));
    const cw = tw + opts.fontSize * 2;
    const ch = opts.fontSize * 4;
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${imgW}" height="${imgH}">` +
      `<defs><pattern id="w" width="${cw}" height="${ch}" patternUnits="userSpaceOnUse">` +
      `<text x="${opts.fontSize}" y="${ch / 2 + opts.fontSize * 0.35}" font-family="${FONT_FAMILY}" ` +
      `font-size="${opts.fontSize}" fill="${fill}" fill-opacity="${opts.opacity}" ` +
      `transform="rotate(-20 ${cw / 2} ${ch / 2})">${xmlEscape(opts.text)}</text>` +
      `</pattern></defs><rect width="100%" height="100%" fill="url(#w)"/></svg>`;
    return { input: Buffer.from(svg), width: imgW, height: imgH };
  }
  const tw = Math.ceil(textWidth(opts.text, opts.fontSize));
  const w = tw + opts.fontSize * 2;
  const h = opts.fontSize * 2;
  const gravityMap: Record<Exclude<Position, "tile">, "centre" | "south east" | "south" | "north west"> = {
    center: "centre",
    "bottom-right": "south east",
    "bottom-center": "south",
    "top-left": "north west",
  };
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">` +
    `<text x="${opts.fontSize}" y="${opts.fontSize * 1.3}" font-family="${FONT_FAMILY}" ` +
    `font-size="${opts.fontSize}" fill="${fill}" fill-opacity="${opts.opacity}">${xmlEscape(opts.text)}</text></svg>`;
  return { input: Buffer.from(svg), width: w, height: h, gravity: gravityMap[opts.position] };
}

export { buildWatermark, FONT_FAMILY, textWidth };

async function readImageBuffer(p: string): Promise<Buffer> {
  return fs.promises.readFile(p);
}

export async function compressImages(ctx: ProcessCtx): Promise<void> {
  const quality = clampInt(ctx.params.quality, 50, 95, 78);
  const maxWidth = clampInt(ctx.params.maxWidth, 16, 20000, 0);
  const format = ["jpg", "webp", "png"].includes(String(ctx.params.format)) ? String(ctx.params.format) : "jpg";
  const entries: { name: string; buffer: Buffer }[] = [];
  const used = new Set<string>();
  for (const f of ctx.files) {
    const { base } = splitBase(f.name);
    let pipe = sharp(await readImageBuffer(f.path)).rotate();
    if (maxWidth > 0) pipe = pipe.resize({ width: maxWidth, withoutEnlargement: true });
    let buf: Buffer;
    let ext: string;
    if (format === "webp") {
      buf = await pipe.webp({ quality }).toBuffer();
      ext = "webp";
    } else if (format === "png") {
      buf = await pipe.png({ compressionLevel: 9 }).toBuffer();
      ext = "png";
    } else {
      // 透明图直接转 JPG 会以黑色拍平 alpha，统一垫白底
      buf = await pipe.flatten({ background: "#ffffff" }).jpeg({ quality, mozjpeg: true }).toBuffer();
      ext = "jpg";
    }
    entries.push({ name: uniqueName(used, `${base}_压缩.${ext}`), buffer: buf });
  }
  await makeZip(entries, path.join(ctx.outputDir, "压缩打包.zip"));
}

export async function watermarkImages(ctx: ProcessCtx): Promise<void> {
  const text = String(ctx.params.text ?? "").trim();
  if (!text) throw new Error("水印文字不能为空");
  const position = (["tile", "center", "bottom-right", "bottom-center", "top-left"].includes(String(ctx.params.position))
    ? String(ctx.params.position)
    : "tile") as Position;
  const opacity = clampInt(ctx.params.opacity, 5, 100, 40) / 100;
  const fontSize = clampInt(ctx.params.fontSize, 12, 200, 36);
  const color = (["white", "black", "red"].includes(String(ctx.params.color)) ? String(ctx.params.color) : "white") as ColorKey;

  const entries: { name: string; buffer: Buffer }[] = [];
  const used = new Set<string>();
  for (const f of ctx.files) {
    const input = await readImageBuffer(f.path);
    const meta = await sharp(input).metadata();
    // EXIF orientation 5~8 表示画面旋转 90°/270°，rotate() 后画布宽高对调，水印尺寸须按旋转后计算
    const rotated = (meta.orientation ?? 1) >= 5;
    const imgW = (rotated ? meta.height : meta.width) ?? 800;
    const imgH = (rotated ? meta.width : meta.height) ?? 600;
    const wm = buildWatermark(imgW, imgH, { text, position, opacity, fontSize, fill: COLORS[color] });
    const buf = await sharp(input)
      .rotate()
      .flatten({ background: "#ffffff" })
      .composite([{ input: wm.input, gravity: wm.gravity }])
      .jpeg({ quality: 88 })
      .toBuffer();
    const { base } = splitBase(f.name);
    entries.push({ name: uniqueName(used, `${base}_水印.jpg`), buffer: buf });
  }
  await makeZip(entries, path.join(ctx.outputDir, "加水印打包.zip"));
}

export async function renameImages(ctx: ProcessCtx): Promise<void> {
  const prefix = String(ctx.params.prefix ?? "photo").replace(/[\\/:*?"<>|]/g, "").trim() || "photo";
  const start = clampInt(ctx.params.startNumber, 0, 1_000_000, 1);
  const digits = clampInt(ctx.params.digits, 1, 3, 2);
  const entries: { name: string; buffer: Buffer }[] = [];
  ctx.files.forEach((f, i) => {
    const ext = path.extname(f.name) || ".jpg";
    const no = String(start + i).padStart(digits, "0");
    entries.push({ name: `${prefix}${no}${ext}`, buffer: fs.readFileSync(f.path) });
  });
  await makeZip(entries, path.join(ctx.outputDir, "改名打包.zip"));
}

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** HEIC 走 heif-convert 预解码（Docker 镜像内含 libheif-examples），其余直接读 */
async function readImageDecoded(p: string): Promise<Buffer> {
  if (/\.(heic|heif)$/i.test(p)) {
    const outJpg = p.replace(/\.(heic|heif)$/i, "_heic.jpg");
    await new Promise<void>((resolve, reject) => {
      execFile("heif-convert", [p, outJpg], { windowsHide: true }, (err) => {
        if (err) reject(new Error("HEIC 解码失败：服务器未安装 libheif（heif-convert）或文件已损坏"));
        else resolve();
      });
    });
    return fs.promises.readFile(outJpg);
  }
  return readImageBuffer(p);
}

/** 图片格式转换：HEIC / WebP / AVIF / TIFF 等批量转 JPG / PNG / WebP */
export async function convertImages(ctx: ProcessCtx): Promise<void> {
  const format = ["jpg", "png", "webp"].includes(String(ctx.params.format)) ? String(ctx.params.format) : "jpg";
  const entries: { name: string; buffer: Buffer }[] = [];
  const used = new Set<string>();
  for (const f of ctx.files) {
    const input = await readImageDecoded(f.path);
    const pipe = sharp(input).rotate();
    let buf: Buffer;
    let ext: string;
    if (format === "png") {
      buf = await pipe.png().toBuffer();
      ext = "png";
    } else if (format === "webp") {
      buf = await pipe.webp({ quality: 90 }).toBuffer();
      ext = "webp";
    } else {
      buf = await pipe.flatten({ background: "#ffffff" }).jpeg({ quality: 90, mozjpeg: true }).toBuffer();
      ext = "jpg";
    }
    entries.push({ name: uniqueName(used, `${splitBase(f.name).base}.${ext}`), buffer: buf });
  }
  await makeZip(entries, path.join(ctx.outputDir, "格式转换.zip"));
}

/** 图片压到指定大小：质量递减 + 必要时缩尺寸，直到不超过目标 KB */
export async function shrinkToSize(ctx: ProcessCtx): Promise<void> {
  const targetKB = clampInt(ctx.params.targetKB, 5, 2000, 50);
  const target = targetKB * 1024;
  const entries: { name: string; buffer: Buffer }[] = [];
  const used = new Set<string>();
  for (const f of ctx.files) {
    const input = await readImageBuffer(f.path);
    let data = (await sharp(input).rotate().toBuffer({ resolveWithObject: true })).data;
    let width = (await sharp(data).metadata()).width ?? 800;
    let quality = 88;
    let out: Buffer | undefined;
    for (let i = 0; i < 30; i++) {
      out = await sharp(data).jpeg({ quality, mozjpeg: true }).toBuffer();
      if (out.length <= target) break;
      quality -= 8;
      if (quality < 24) {
        width = Math.max(80, Math.floor(width * 0.8));
        data = await sharp(data).resize({ width }).toBuffer();
        quality = 80;
      }
    }
    if (!out || out.length > target) {
      throw new Error(`无法压到 ${targetKB}KB 以内，请尝试缩小图片尺寸`);
    }
    entries.push({ name: uniqueName(used, `${splitBase(f.name).base}_${targetKB}KB.jpg`), buffer: out });
  }
  await makeZip(entries, path.join(ctx.outputDir, "指定大小压缩.zip"));
}

/** 批量改尺寸：宽高都填 → 裁切/留白；只填一边 → 等比缩放 */
export async function resizeImages(ctx: ProcessCtx): Promise<void> {
  const width = clampInt(ctx.params.width, 1, 10000, 0);
  const height = clampInt(ctx.params.height, 1, 10000, 0);
  if (!width && !height) throw new Error("请至少填写宽度或高度");
  const fit = String(ctx.params.fit) === "contain" ? "contain" : "cover";
  const format = ["jpg", "png", "webp"].includes(String(ctx.params.format)) ? String(ctx.params.format) : "jpg";
  const suffix = width && height ? `_${width}x${height}` : width ? `_w${width}` : `_h${height}`;

  const entries: { name: string; buffer: Buffer }[] = [];
  const used = new Set<string>();
  for (const f of ctx.files) {
    let pipe = sharp(await readImageBuffer(f.path)).rotate();
    if (width && height) {
      pipe =
        fit === "contain"
          ? pipe.resize({ width, height, fit: "contain", background: "#ffffff" })
          : pipe.resize({ width, height, fit: "cover" });
    } else if (width) {
      pipe = pipe.resize({ width });
    } else {
      pipe = pipe.resize({ height });
    }
    let buf: Buffer;
    let ext: string;
    if (format === "png") {
      buf = await pipe.png().toBuffer();
      ext = "png";
    } else if (format === "webp") {
      buf = await pipe.webp({ quality: 85 }).toBuffer();
      ext = "webp";
    } else {
      buf = await pipe.flatten({ background: "#ffffff" }).jpeg({ quality: 90, mozjpeg: true }).toBuffer();
      ext = "jpg";
    }
    entries.push({ name: uniqueName(used, `${splitBase(f.name).base}${suffix}.${ext}`), buffer: buf });
  }
  await makeZip(entries, path.join(ctx.outputDir, "改尺寸打包.zip"));
}

/** 图片拼接：纵向长图 / 横向拼接，按最小边统一尺寸后逐张排布 */
export async function mergeImages(ctx: ProcessCtx): Promise<void> {
  if (ctx.files.length < 2) throw new Error("至少需要 2 张图片");
  const vertical = String(ctx.params.direction) !== "horizontal";
  const gap = clampInt(ctx.params.gap, 0, 50, 0);

  const normalized: Buffer[] = [];
  for (const f of ctx.files) {
    normalized.push(await sharp(await readImageBuffer(f.path)).rotate().png().toBuffer());
  }
  const metas = await Promise.all(normalized.map((b) => sharp(b).metadata()));

  let canvasW: number;
  let canvasH: number;
  const scaled: { data: Buffer; info: { width: number; height: number; channels: number } }[] = [];
  if (vertical) {
    canvasW = Math.min(...metas.map((m) => m.width ?? 0));
    if (!canvasW) throw new Error("无法读取图片尺寸");
    let total = gap * (normalized.length - 1);
    for (const b of normalized) {
      const r = await sharp(b).resize({ width: canvasW }).raw().toBuffer({ resolveWithObject: true });
      scaled.push(r);
      total += r.info.height;
    }
    canvasH = total;
  } else {
    canvasH = Math.min(...metas.map((m) => m.height ?? 0));
    if (!canvasH) throw new Error("无法读取图片尺寸");
    let total = gap * (normalized.length - 1);
    for (const b of normalized) {
      const r = await sharp(b).resize({ height: canvasH }).raw().toBuffer({ resolveWithObject: true });
      scaled.push(r);
      total += r.info.width;
    }
    canvasW = total;
  }
  // 超长图会占满内存且超出常见查看器能力，引导分批
  if (canvasH > 20000 || canvasW > 20000) {
    throw new Error("拼接结果超过 20000px，请减少图片数量或分批拼接");
  }

  const parts: sharp.OverlayOptions[] = [];
  let offset = 0;
  for (const s of scaled) {
    parts.push({
      input: s.data,
      raw: { width: s.info.width, height: s.info.height, channels: s.info.channels as sharp.Channels },
      top: vertical ? offset : 0,
      left: vertical ? 0 : offset,
    });
    offset += (vertical ? s.info.height : s.info.width) + gap;
  }
  const canvas = sharp({ create: { width: canvasW, height: canvasH, channels: 3, background: "#ffffff" } });
  const out = await canvas.composite(parts).jpeg({ quality: 92, mozjpeg: true }).toBuffer();
  fs.writeFileSync(path.join(ctx.outputDir, "拼接长图.jpg"), out);
}

/** 长图切割：切 N 段 / 按高度切 / 居中九宫格 */
export async function splitImage(ctx: ProcessCtx): Promise<void> {
  const mode = ["count", "height", "grid"].includes(String(ctx.params.mode)) ? String(ctx.params.mode) : "count";
  const input = await readImageBuffer(ctx.files[0]!.path);
  const base = splitBase(ctx.files[0]!.name).base.slice(0, 40) || "image";
  const norm = await sharp(input).rotate().png().toBuffer();
  const meta = await sharp(norm).metadata();
  const w = meta.width ?? 0;
  const h = meta.height ?? 0;
  if (!w || !h) throw new Error("无法读取图片尺寸");

  const regions: { left: number; top: number; width: number; height: number }[] = [];
  if (mode === "grid") {
    const side = Math.min(w, h);
    const left = Math.floor((w - side) / 2);
    const top = Math.floor((h - side) / 2);
    const cell = Math.floor(side / 3);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const cw = c === 2 ? side - cell * 2 : cell;
        const ch = r === 2 ? side - cell * 2 : cell;
        regions.push({ left: left + c * cell, top: top + r * cell, width: cw, height: ch });
      }
    }
  } else if (mode === "height") {
    const sliceH = clampInt(ctx.params.sliceHeight, 100, 5000, 1200);
    const n = Math.ceil(h / sliceH);
    for (let i = 0; i < n; i++) {
      const height = Math.min(sliceH, h - sliceH * i);
      regions.push({ left: 0, top: sliceH * i, width: w, height });
    }
  } else {
    const n = clampInt(ctx.params.count, 2, 20, 3);
    const sliceH = Math.floor(h / n);
    if (sliceH < 1) throw new Error("图片太小，切不了这么多段");
    for (let i = 0; i < n; i++) {
      const height = i === n - 1 ? h - sliceH * (n - 1) : sliceH;
      regions.push({ left: 0, top: sliceH * i, width: w, height });
    }
  }

  const entries: { name: string; buffer: Buffer }[] = [];
  const used = new Set<string>();
  for (const [i, rg] of regions.entries()) {
    const buf = await sharp(norm).extract(rg).jpeg({ quality: 92, mozjpeg: true }).toBuffer();
    entries.push({ name: uniqueName(used, `${base}_${String(i + 1).padStart(2, "0")}.jpg`), buffer: buf });
  }
  if (entries.length === 1) {
    fs.writeFileSync(path.join(ctx.outputDir, entries[0]!.name), entries[0]!.buffer);
    return;
  }
  await makeZip(entries, path.join(ctx.outputDir, "切图打包.zip"));
}

/** zip 内重名会静默覆盖丢文件：重名时追加 -2/-3 序号 */
function uniqueName(used: Set<string>, name: string): string {
  if (!used.has(name)) {
    used.add(name);
    return name;
  }
  const { base, ext } = splitBase(name);
  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}${ext}`;
    if (!used.has(candidate)) {
      used.add(candidate);
      return candidate;
    }
  }
}
