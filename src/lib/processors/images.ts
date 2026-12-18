import fs from "fs";
import path from "path";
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
  opts: { text: string; position: Position; opacity: number; fontSize: number; color: ColorKey }
): { input: Buffer; gravity?: "centre" | "south east" | "south" | "north west" } {
  const fill = COLORS[opts.color] ?? COLORS.white;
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
    return { input: Buffer.from(svg) };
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
  return { input: Buffer.from(svg), gravity: gravityMap[opts.position] };
}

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
    const wm = buildWatermark(imgW, imgH, { text, position, opacity, fontSize, color });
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
