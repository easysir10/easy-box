"use client";

import { useEffect, useRef, useState } from "react";
import {
  buildWatermarkSvg,
  FONT_FAMILY,
  svgToDataUrl,
  watermarkPlacement,
  type WatermarkPosition,
} from "@/lib/watermarkSvg";

/** 支持参数效果预览的工具 */
export const PREVIEW_TOOLS = new Set([
  "pdf-stamp",
  "image-watermark",
  "image-compress",
  "image-convert",
  "image-resize",
  "image-shrink",
]);

type Props = { toolId: string; file: File; params: Record<string, string> };

type Overlay = { url: string; left: number; top: number; width: number; height: number };

type PreviewState = {
  url: string; // 预览图（objectURL），空串 = 无图只有文字说明
  width: number;
  height: number;
  overlay?: Overlay;
  note?: string;
};

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function fmtSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

const MIME: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("编码失败"))), mime, quality);
  });
}

async function decodeImage(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return await createImageBitmap(file);
  }
}

/** 与服务器 shrinkToSize 一致的取舍：质量递减，不够再缩宽 */
async function shrinkEstimate(
  bmp: ImageBitmap,
  targetKB: number
): Promise<{ blob: Blob; width: number; height: number } | null> {
  const target = targetKB * 1024;
  let width = bmp.width;
  let quality = 88;
  for (let i = 0; i < 24; i++) {
    const scale = width === bmp.width ? 1 : width / bmp.width;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bmp.width * scale));
    canvas.height = Math.max(1, Math.round(bmp.height * scale));
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await canvasToBlob(canvas, "image/jpeg", quality / 100);
    if (blob.size <= target) return { blob, width: canvas.width, height: canvas.height };
    quality -= 8;
    if (quality < 24) {
      width = Math.max(80, Math.floor(width * 0.8));
      quality = 80;
    }
  }
  return null;
}

function drawWatermarkedPdfBase(
  text: string,
  numPages: number,
  pageW: number,
  pageH: number,
  params: Record<string, string>
): Overlay {
  const mode = String(params.mode) === "watermark" ? "watermark" : "pagenum";
  if (mode === "pagenum") {
    const fontSize = clampInt(params.fontSize, 12, 120, 36);
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(pageW)}" height="${Math.ceil(pageH)}">` +
      `<text x="${pageW / 2}" y="${pageH - fontSize * 0.8}" text-anchor="middle" font-family="${FONT_FAMILY}" ` +
      `font-size="${fontSize}" fill="#475569" fill-opacity="0.85">1 / ${numPages}</text></svg>`;
    return { url: svgToDataUrl(svg), left: 0, top: 0, width: pageW, height: pageH };
  }
  const fontSize = clampInt(params.fontSize, 12, 120, 36);
  const opacity = Math.max(10, Math.min(100, Math.round(Number(params.opacity) || 30))) / 100;
  const position = (String(params.position) === "center" || String(params.position) === "bottom-right"
    ? String(params.position)
    : "tile") as WatermarkPosition;
  const wm = buildWatermarkSvg(pageW, pageH, { text, position, opacity, fontSize, fill: "#64748b" });
  return { url: svgToDataUrl(wm.svg), ...watermarkPlacement(wm, pageW, pageH) };
}

export default function ToolPreview({ toolId, file, params }: Props) {
  const [state, setState] = useState<PreviewState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const blobRef = useRef<string | null>(null);

  const takeUrl = (blob: Blob): string => {
    if (blobRef.current) URL.revokeObjectURL(blobRef.current);
    const u = URL.createObjectURL(blob);
    blobRef.current = u;
    return u;
  };
  useEffect(
    () => () => {
      if (blobRef.current) URL.revokeObjectURL(blobRef.current);
    },
    []
  );

  const paramsKey = JSON.stringify(params);

  useEffect(() => {
    let cancelled = false;
    let doc: { destroy: () => void } | null = null;

    const timer = setTimeout(() => {
      (async () => {
        setLoading(true);
        setError("");
        try {
          if (toolId === "pdf-stamp") {
            const pdfjs = await import("pdfjs-dist");
            pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
            const data = new Uint8Array(await file.arrayBuffer());
            const d = await pdfjs.getDocument({ data }).promise;
            doc = d;
            if (cancelled) return;
            const page = await d.getPage(1);
            const base = page.getViewport({ scale: 1 });
            const viewport = page.getViewport({ scale: Math.min(860 / base.width, 2) });
            const canvas = document.createElement("canvas");
            canvas.width = Math.ceil(viewport.width);
            canvas.height = Math.ceil(viewport.height);
            await page.render({ canvasContext: canvas.getContext("2d")!, viewport }).promise;
            if (cancelled) return;
            const blob = await canvasToBlob(canvas, "image/png");
            const mode = String(params.mode) === "watermark" ? "watermark" : "pagenum";
            const text = String(params.text ?? "").trim();
            const overlay =
              mode === "pagenum" || text ? drawWatermarkedPdfBase(text, d.numPages, base.width, base.height, params) : undefined;
            const note =
              mode === "pagenum"
                ? `第 1 页效果，页码按「第 X 页 / 共 ${d.numPages} 页」逐页生成`
                : text
                  ? "第 1 页效果，每一页都会叠加同样水印"
                  : "填写水印文字后即可预览效果";
            if (cancelled) return;
            setState({ url: takeUrl(blob), width: base.width, height: base.height, overlay, note });
          } else {
            const bmp = await decodeImage(file);
            if (cancelled) return;

            if (toolId === "image-watermark") {
              const text = String(params.text ?? "").trim();
              if (!text) {
                bmp.close();
                setState({ url: "", width: bmp.width, height: bmp.height, note: "填写水印文字后即可预览效果" });
                return;
              }
              const fontSize = clampInt(params.fontSize, 12, 200, 36);
              const opacity = clampInt(params.opacity, 5, 100, 40) / 100;
              const colors: Record<string, string> = { white: "#ffffff", black: "#111111", red: "#e11d48" };
              const fill = colors[String(params.color)] ?? "#ffffff";
              const position = (["tile", "center", "bottom-right", "bottom-center", "top-left"].includes(String(params.position))
                ? String(params.position)
                : "tile") as WatermarkPosition;
              const wm = buildWatermarkSvg(bmp.width, bmp.height, { text, position, opacity, fontSize, fill });
              const overlay: Overlay = { url: svgToDataUrl(wm.svg), ...watermarkPlacement(wm, bmp.width, bmp.height) };
              if (cancelled) return;
              setState({
                url: takeUrl(file),
                width: bmp.width,
                height: bmp.height,
                overlay,
                note: "输出为 JPG（画质 88），批量文件同样处理",
              });
              bmp.close();
              return;
            }

            let canvas = document.createElement("canvas");
            let quality: number | undefined;
            let format = "jpg";
            let note = "";
            let padWhite = false;

            if (toolId === "image-compress") {
              const maxWidth = clampInt(params.maxWidth, 16, 20000, 0);
              const q = clampInt(params.quality, 50, 95, 78);
              quality = q / 100;
              format = ["jpg", "webp", "png"].includes(String(params.format)) ? String(params.format) : "jpg";
              const scale = maxWidth > 0 && bmp.width > maxWidth ? maxWidth / bmp.width : 1;
              canvas.width = Math.max(1, Math.round(bmp.width * scale));
              canvas.height = Math.max(1, Math.round(bmp.height * scale));
              note = `画质 ${q}${maxWidth > 0 ? ` · 最长边按宽 ${maxWidth}px 缩放` : " · 保持原尺寸"}`;
            } else if (toolId === "image-convert") {
              format = ["jpg", "png", "webp"].includes(String(params.format)) ? String(params.format) : "jpg";
              quality = format === "webp" ? 0.9 : undefined;
              canvas.width = bmp.width;
              canvas.height = bmp.height;
            } else if (toolId === "image-resize") {
              const width = clampInt(params.width, 1, 10000, 0);
              const height = clampInt(params.height, 1, 10000, 0);
              const fit = String(params.fit) === "contain" ? "contain" : "cover";
              format = ["jpg", "png", "webp"].includes(String(params.format)) ? String(params.format) : "jpg";
              quality = format === "webp" ? 0.85 : undefined;
              if (width && height) {
                canvas.width = width;
                canvas.height = height;
                padWhite = fit === "contain";
              } else if (width) {
                canvas.width = width;
                canvas.height = Math.max(1, Math.round((bmp.height * width) / bmp.width));
              } else {
                canvas.height = height;
                canvas.width = Math.max(1, Math.round((bmp.width * height) / bmp.height));
              }
              note = width && height ? (fit === "contain" ? "完整留白（白底补齐）" : "填满裁切") : "等比缩放";
            } else {
              const targetKB = clampInt(params.targetKB, 5, 2000, 50);
              const r = await shrinkEstimate(bmp, targetKB);
              if (cancelled) return;
              bmp.close();
              if (!r) {
                setState({
                  url: "",
                  width: 0,
                  height: 0,
                  note: `浏览器预估难以压到 ${targetKB}KB；正式处理会继续自动在画质与尺寸间取舍`,
                });
                return;
              }
              setState({
                url: takeUrl(r.blob),
                width: r.width,
                height: r.height,
                note: `预估输出 ≈ ${fmtSize(r.blob.size)}（目标 ≤ ${targetKB}KB）· ${r.width}×${r.height}px`,
              });
              return;
            }

            const ctx = canvas.getContext("2d")!;
            if (format === "jpg" || padWhite) {
              ctx.fillStyle = "#ffffff";
              ctx.fillRect(0, 0, canvas.width, canvas.height);
            }
            let dx = 0;
            let dy = 0;
            let dw = canvas.width;
            let dh = canvas.height;
            const pW = clampInt(params.width, 1, 10000, 0);
            const pH = clampInt(params.height, 1, 10000, 0);
            if (toolId === "image-resize" && pW && pH) {
              const fit = String(params.fit) === "contain" ? "contain" : "cover";
              const scale =
                fit === "cover"
                  ? Math.max(canvas.width / bmp.width, canvas.height / bmp.height)
                  : Math.min(canvas.width / bmp.width, canvas.height / bmp.height);
              dw = bmp.width * scale;
              dh = bmp.height * scale;
              dx = (canvas.width - dw) / 2;
              dy = (canvas.height - dh) / 2;
            }
            ctx.drawImage(bmp, dx, dy, dw, dh);
            bmp.close();
            const blob = await canvasToBlob(canvas, MIME[format]!, quality);
            if (cancelled) return;
            setState({
              url: takeUrl(blob),
              width: canvas.width,
              height: canvas.height,
              note: `${note} · 输出 ${canvas.width}×${canvas.height}px · 预估大小 ≈ ${fmtSize(blob.size)}（浏览器编码，与服务器结果略有差异）`,
            });
          }
        } catch {
          if (!cancelled) setError("该文件浏览器无法直接解码预览（如 HEIC 或加密 PDF），不影响正式处理");
        } finally {
          setLoading(false);
          if (doc) doc.destroy();
        }
      })();
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (doc) doc.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toolId, file, paramsKey]);

  const watermarkMissing =
    (toolId === "image-watermark" && !String(params.text ?? "").trim()) ||
    (toolId === "pdf-stamp" && String(params.mode) === "watermark" && !String(params.text ?? "").trim());

  const overlayStyle = (o: Overlay) => ({
    left: `${(o.left / state!.width) * 100}%`,
    top: `${(o.top / state!.height) * 100}%`,
    width: `${(o.width / state!.width) * 100}%`,
    height: `${(o.height / state!.height) * 100}%`,
  });

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-7">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-[15.5px] font-semibold text-slate-900">效果预览</h2>
        <span className="text-[12.5px] text-slate-400">按当前参数实时生成</span>
      </div>
      {error ? (
        <p className="rounded-xl bg-slate-50 px-4 py-3 text-[13px] leading-[1.6] text-slate-500">{error}</p>
      ) : watermarkMissing ? (
        <p className="rounded-xl bg-slate-50 px-4 py-3 text-[13px] text-slate-500">填写水印文字后即可预览效果</p>
      ) : (
        <div className="space-y-3">
          <div className="flex justify-center overflow-hidden rounded-xl bg-slate-100 p-3">
            {state?.url ? (
              <div className="relative inline-block">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={state.url} alt="效果预览" className="block max-h-[420px] max-w-full" />
                {state.overlay && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={state.overlay.url} alt="水印效果" className="absolute" style={overlayStyle(state.overlay)} />
                )}
              </div>
            ) : state?.note ? (
              <p className="px-4 py-8 text-center text-[13px] text-slate-500">{state.note}</p>
            ) : (
              <p className="px-4 py-8 text-center text-[13px] text-slate-400">正在生成预览…</p>
            )}
          </div>
          {state?.note && <p className="text-[12.5px] leading-[1.6] text-slate-400">{state.note}</p>}
          {loading && state?.url && <p className="text-[12px] text-slate-400">参数已变化，正在更新预览…</p>}
        </div>
      )}
    </div>
  );
}
