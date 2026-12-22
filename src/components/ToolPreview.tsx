"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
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
  "idphoto",
]);

type Props = {
  toolId: string;
  file: File;
  params: Record<string, string>;
  onHints?: (hints: Record<string, string>) => void;
};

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

type FaceBox = { x: number; y: number; width: number; height: number };

/** 浏览器 Shape Detection API 可用时做人脸提示；不支持时返回 null，不下载额外模型。 */
async function detectFace(bmp: ImageBitmap): Promise<FaceBox | null> {
  type DetectorCtor = new (options?: { fastMode?: boolean; maxDetectedFaces?: number }) => {
    detect(input: CanvasImageSource): Promise<Array<{ boundingBox: FaceBox }>>;
  };
  const Ctor = (window as unknown as { FaceDetector?: DetectorCtor }).FaceDetector;
  if (!Ctor) return null;
  try {
    const detector = new Ctor({ fastMode: true, maxDetectedFaces: 1 });
    const faces = await detector.detect(bmp);
    const box = faces[0]?.boundingBox;
    return box && box.width > 0 && box.height > 0 ? box : null;
  } catch {
    return null;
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

/** 预览画布 + 缩放/拖动，内嵌卡片与放大弹窗共用 */
function ZoomArea({ state, imgClass }: { state: PreviewState; imgClass: string }) {
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const zoomRef = useRef(1);
  const offsetRef = useRef({ x: 0, y: 0 });
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const draggingRef = useRef(false);
  const movedRef = useRef(0);

  const setOffsetSynced = (o: { x: number; y: number }) => {
    offsetRef.current = o;
    setOffset(o);
  };

  const clampOffsetFor = (z: number, o: { x: number; y: number }) => {
    const el = wrapperRef.current;
    if (!el || z <= 1) return { x: 0, y: 0 };
    const maxX = (el.offsetWidth * (z - 1)) / 2;
    const maxY = (el.offsetHeight * (z - 1)) / 2;
    return {
      x: Math.min(maxX, Math.max(-maxX, o.x)),
      y: Math.min(maxY, Math.max(-maxY, o.y)),
    };
  };

  function applyZoom(z: number, resetOffset = false) {
    const prev = zoomRef.current;
    const nz = Math.min(8, Math.max(0.5, z));
    zoomRef.current = nz;
    setZoom(nz);
    if (resetOffset || nz === 1) {
      setOffsetSynced({ x: 0, y: 0 });
      return;
    }
    setOffsetSynced(clampOffsetFor(nz, { x: (offsetRef.current.x * nz) / prev, y: (offsetRef.current.y * nz) / prev }));
  }

  const zoomToActual = () => {
    const el = wrapperRef.current;
    if (!el) return;
    const fitWidth = el.offsetWidth / zoomRef.current;
    if (fitWidth > 0 && state.width > 0) applyZoom(state.width / fitWidth);
  };

  // 新预览图重置缩放
  useEffect(() => {
    zoomRef.current = 1;
    offsetRef.current = { x: 0, y: 0 };
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setDragging(false);
    draggingRef.current = false;
  }, [state.url]);

  // Ctrl/⌘ + 滚轮缩放（需要非被动监听才能阻止页面缩放/滚动）
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      applyZoom(zoomRef.current * (e.deltaY < 0 ? 1.12 : 1 / 1.12));
    };
    vp.addEventListener("wheel", onWheel, { passive: false });
    return () => vp.removeEventListener("wheel", onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.url]);

  const onViewportPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || zoomRef.current <= 1) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // 个别浏览器对已释放的 pointer 抛错，忽略即可
    }
    draggingRef.current = true;
    setDragging(true);
    movedRef.current = 0;
    dragRef.current = { x: e.clientX, y: e.clientY, ox: offsetRef.current.x, oy: offsetRef.current.y };
  };
  const onViewportPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || !draggingRef.current) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    movedRef.current = Math.max(movedRef.current, Math.abs(dx) + Math.abs(dy));
    setOffsetSynced(clampOffsetFor(zoomRef.current, { x: d.ox + dx, y: d.oy + dy }));
  };
  const endDrag = () => {
    draggingRef.current = false;
    setDragging(false);
    dragRef.current = null;
  };

  const overlayStyle = (o: Overlay) => ({
    left: `${(o.left / state.width) * 100}%`,
    top: `${(o.top / state.height) * 100}%`,
    width: `${(o.width / state.width) * 100}%`,
    height: `${(o.height / state.height) * 100}%`,
  });

  return (
    <>
      <div
        ref={viewportRef}
        onPointerDown={onViewportPointerDown}
        onPointerMove={onViewportPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        className={`flex justify-center overflow-hidden rounded-xl bg-slate-100 p-3 ${zoom > 1 ? "touch-none" : ""}`}
      >
        <div
          ref={wrapperRef}
          className="relative inline-block touch-none select-none"
          style={{
            transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})`,
            transformOrigin: "center",
            cursor: dragging ? "grabbing" : zoom > 1 ? "grab" : "default",
          }}
          onDragStart={(e) => e.preventDefault()}
          onDoubleClick={() => {
            // 拖动后的松手可能紧跟一次双击，移动过的拖动不当作双击
            if (movedRef.current > 6) return;
            if (zoom === 1) applyZoom(2);
            else applyZoom(1, true);
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={state.url} alt="效果预览" className={`block max-w-full ${imgClass}`} draggable={false} />
          {state.overlay && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={state.overlay.url}
              alt="水印效果"
              className="absolute"
              style={overlayStyle(state.overlay)}
              draggable={false}
            />
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-1.5 text-[12.5px] text-slate-500">
        <button
          type="button"
          onClick={() => applyZoom(zoomRef.current / 1.25)}
          disabled={zoom <= 0.5}
          aria-label="缩小"
          className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-[14px] transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          −
        </button>
        <span className="w-12 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
        <button
          type="button"
          onClick={() => applyZoom(zoomRef.current * 1.25)}
          disabled={zoom >= 8}
          aria-label="放大"
          className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-[14px] transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          +
        </button>
        <button
          type="button"
          onClick={() => applyZoom(1, true)}
          className="h-7 rounded-md border border-slate-200 px-2 transition hover:bg-slate-50"
        >
          适应
        </button>
        <button
          type="button"
          onClick={zoomToActual}
          className="h-7 rounded-md border border-slate-200 px-2 transition hover:bg-slate-50"
        >
          1:1
        </button>
        <span className="ml-1 text-[11.5px] text-slate-400">Ctrl+滚轮缩放 · 双击放大 · 放大后拖动查看局部</span>
      </div>
    </>
  );
}

export default function ToolPreview({ toolId, file, params, onHints }: Props) {
  const [state, setState] = useState<PreviewState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const blobRef = useRef<string | null>(null);
  const onHintsRef = useRef(onHints);
  useEffect(() => {
    onHintsRef.current = onHints;
  }, [onHints]);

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

  // 弹窗打开时锁定背景滚动，Esc 关闭
  useEffect(() => {
    if (!modalOpen) return;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setModalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [modalOpen]);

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

            if (toolId === "idphoto") {
              const face = await detectFace(bmp);
              if (cancelled) {
                bmp.close();
                return;
              }
              const hints: Record<string, string> = face ? {
                faceX: (face.x / bmp.width).toFixed(5),
                faceY: (face.y / bmp.height).toFixed(5),
                faceW: (face.width / bmp.width).toFixed(5),
                faceH: (face.height / bmp.height).toFixed(5),
              } : {};
              onHintsRef.current?.(hints);

              let outW = 295;
              let outH = 413;
              if (params.spec === "2inch") { outW = 413; outH = 579; }
              else if (params.spec === "s2inch") { outW = 413; outH = 531; }
              else if (params.spec === "custom") {
                outW = clampInt(params.customW, 80, 2000, 295);
                outH = clampInt(params.customH, 80, 2000, 413);
              }

              const faceBox = face && face.width > 0 && face.height > 0 ? {
                x0: face.x,
                y0: face.y,
                x1: face.x + face.width,
                y1: face.y + face.height,
              } : null;
              const subject = faceBox ? (() => {
                const faceW = faceBox.x1 - faceBox.x0;
                const faceH = faceBox.y1 - faceBox.y0;
                const centerX = (faceBox.x0 + faceBox.x1) / 2;
                const y0 = Math.max(0, faceBox.y0 - faceH * 0.6);
                const y1 = Math.min(bmp.height - 1, faceBox.y1 + faceH * 3.4);
                const halfW = Math.max(faceW * 1.6, (y1 - y0) * 0.34);
                return {
                  x0: Math.max(0, Math.min(bmp.width - 1, Math.round(centerX - halfW))),
                  x1: Math.max(0, Math.min(bmp.width - 1, Math.round(centerX + halfW))),
                  y0: Math.max(0, Math.min(bmp.height - 1, Math.round(y0))),
                  y1: Math.max(0, Math.min(bmp.height - 1, Math.round(y1))),
                };
              })() : {
                x0: Math.round(bmp.width * 0.15),
                x1: Math.round(bmp.width * 0.85),
                y0: Math.round(bmp.height * 0.08),
                y1: Math.round(bmp.height * 0.94),
              };
              const personH = subject.y1 - subject.y0 + 1;
              const personHeight = clampInt(params.personHeight, 50, 90, 72);
              const offsetX = clampInt(params.offsetX, -30, 30, 0);
              const offsetY = clampInt(params.offsetY, -30, 30, 0);
              const aspect = outW / outH;
              let cropH = personH / (personHeight / 100);
              let cropW = cropH * aspect;
              if (cropW > bmp.width) {
                cropW = bmp.width;
                cropH = cropW / aspect;
              }
              const cx = (subject.x0 + subject.x1 + 1) / 2 + (offsetX / 100) * cropW;
              const left = Math.max(0, Math.min(Math.round(cx - cropW / 2), bmp.width - Math.round(cropW)));
              const top = Math.max(0, Math.min(
                Math.round(subject.y0 - cropH * 0.1 + (offsetY / 100) * cropH),
                bmp.height - Math.round(cropH)
              ));
              const cw = Math.max(1, Math.min(Math.round(cropW), bmp.width - left));
              const ch = Math.max(1, Math.min(Math.round(cropH), bmp.height - top));
              const canvas = document.createElement("canvas");
              canvas.width = outW;
              canvas.height = outH;
              const ctx = canvas.getContext("2d")!;
              const bg = String(params.bg) === "blue" ? "#438edb"
                : String(params.bg) === "red" ? "#e8281e" : "#ffffff";
              ctx.fillStyle = bg;
              ctx.fillRect(0, 0, outW, outH);
              ctx.drawImage(bmp, left, top, cw, ch, 0, 0, outW, outH);
              bmp.close();
              const blob = await canvasToBlob(canvas, "image/jpeg", 0.88);
              if (cancelled) return;
              setState({
                url: takeUrl(blob),
                width: outW,
                height: outH,
                note: face
                  ? `已检测到人脸并作为构图参考 · ${outW}×${outH}px 构图示意（正式处理会 AI 换底色）`
                  : `构图示意 ${outW}×${outH}px；当前浏览器不支持自动人脸检测，正式处理按人物主体自动识别并换底色`,
              });
              return;
            }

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

  return (
    <>
      <div className="rounded-2xl border border-slate-200/80 bg-white p-7">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-[15.5px] font-semibold text-slate-900">效果预览</h2>
          {state?.url ? (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex h-7.5 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-[12.5px] font-medium text-slate-600 transition hover:border-sky-300 hover:text-sky-700"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-3.5 w-3.5">
                <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              放大预览
            </button>
          ) : (
            <span className="text-[12.5px] text-slate-400">按当前参数实时生成</span>
          )}
        </div>
        {error ? (
          <p className="rounded-xl bg-slate-50 px-4 py-3 text-[13px] leading-[1.6] text-slate-500">{error}</p>
        ) : watermarkMissing ? (
          <p className="rounded-xl bg-slate-50 px-4 py-3 text-[13px] text-slate-500">填写水印文字后即可预览效果</p>
        ) : (
          <div className="space-y-3">
            {state?.url ? (
              <ZoomArea state={state} imgClass="max-h-[420px]" />
            ) : (
              <div className="flex justify-center overflow-hidden rounded-xl bg-slate-100 p-3">
                <p className="px-4 py-8 text-center text-[13px] text-slate-500">
                  {state?.note ?? (loading ? "正在生成预览…" : "选择文件后生成预览")}
                </p>
              </div>
            )}
            {state?.url && state.note && <p className="text-[12.5px] leading-[1.6] text-slate-400">{state.note}</p>}
            {loading && state?.url && <p className="text-[12px] text-slate-400">参数已变化，正在更新预览…</p>}
          </div>
        )}
      </div>

      {modalOpen && state?.url && (
        <div
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/70 p-4 sm:p-8"
        >
          <div className="flex max-h-full w-full max-w-5xl flex-col gap-3 rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[15px] font-semibold text-slate-900">效果预览</p>
                {state.note && <p className="mt-0.5 truncate text-[12.5px] text-slate-400">{state.note}</p>}
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="关闭"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition hover:bg-slate-50 hover:text-slate-700"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4">
                  <path d="M18 6 6 18M6 6l12 12" strokeLinecap="round" />
                </svg>
              </button>
            </div>
            <ZoomArea state={state} imgClass="max-h-[68vh]" />
            <p className="text-center text-[11.5px] text-slate-400">按 Esc 或点击遮罩关闭</p>
          </div>
        </div>
      )}
    </>
  );
}
