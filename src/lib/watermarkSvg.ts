/** 水印 SVG 生成（纯函数，无 Node 依赖）：服务端 sharp 与浏览器预览共用，保证所见即所得 */

export const FONT_FAMILY = "Noto Sans CJK SC, Microsoft YaHei, PingFang SC, sans-serif";

export type WatermarkPosition = "tile" | "center" | "bottom-right" | "bottom-center" | "top-left";

export type WatermarkSvg = {
  svg: string;
  width: number;
  height: number;
  gravity?: "centre" | "south east" | "south" | "north west";
};

export function xmlEscape(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
}

export function textWidth(text: string, fontSize: number): number {
  let w = 0;
  for (const ch of text) {
    w += /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(ch) ? fontSize : fontSize * 0.55;
  }
  return w;
}

export function buildWatermarkSvg(
  imgW: number,
  imgH: number,
  opts: { text: string; position: WatermarkPosition; opacity: number; fontSize: number; fill: string }
): WatermarkSvg {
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
    return { svg, width: imgW, height: imgH };
  }
  const tw = Math.ceil(textWidth(opts.text, opts.fontSize));
  const w = tw + opts.fontSize * 2;
  const h = opts.fontSize * 2;
  const gravityMap: Record<Exclude<WatermarkPosition, "tile">, "centre" | "south east" | "south" | "north west"> = {
    center: "centre",
    "bottom-right": "south east",
    "bottom-center": "south",
    "top-left": "north west",
  };
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">` +
    `<text x="${opts.fontSize}" y="${opts.fontSize * 1.3}" font-family="${FONT_FAMILY}" ` +
    `font-size="${opts.fontSize}" fill="${fill}" fill-opacity="${opts.opacity}">${xmlEscape(opts.text)}</text></svg>`;
  return { svg, width: w, height: h, gravity: gravityMap[opts.position] };
}

/** 与页面/画布左上角对齐的绝对定位（百分比），浏览器叠加预览用 */
export function watermarkPlacement(
  wm: WatermarkSvg,
  imgW: number,
  imgH: number
): { left: number; top: number; width: number; height: number } {
  if (!wm.gravity) return { left: 0, top: 0, width: wm.width, height: wm.height };
  // sharp gravity：centre=水平垂直居中；south=底部居中；south east=右下；north west=左上
  const x = wm.gravity === "centre" ? (imgW - wm.width) / 2 : wm.gravity === "south east" ? imgW - wm.width : wm.gravity === "south" ? (imgW - wm.width) / 2 : 0;
  const y = wm.gravity === "centre" ? (imgH - wm.height) / 2 : wm.gravity === "north west" ? 0 : imgH - wm.height;
  return { left: x, top: y, width: wm.width, height: wm.height };
}

/** svg 字符串 → data URL（预览叠加层） */
export function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
