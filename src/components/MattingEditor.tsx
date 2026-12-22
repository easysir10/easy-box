"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";

const MAX_PIXELS = 4_000_000;
const MAX_HISTORY = 6;

async function decodeBlob(blob: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(blob, { imageOrientation: "from-image" });
  } catch {
    return await createImageBitmap(blob);
  }
}

function alphaSnapshot(data: ImageData): Uint8ClampedArray {
  const alpha = new Uint8ClampedArray(data.width * data.height);
  for (let i = 0; i < alpha.length; i++) alpha[i] = data.data[i * 4 + 3]!;
  return alpha;
}

export default function MattingEditor({ jobId, cutoutName }: { jobId: string; cutoutName: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const currentRef = useRef<ImageData | null>(null);
  const sourceDataRef = useRef<ImageData | null>(null);
  const initialAlphaRef = useRef<Uint8ClampedArray | null>(null);
  const historyRef = useRef<Uint8ClampedArray[]>([]);
  const sourceBmpRef = useRef<ImageBitmap | null>(null);
  const paintingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [message, setMessage] = useState("");
  const [mode, setMode] = useState<"erase" | "restore">("erase");
  const [brushSize, setBrushSize] = useState(28);
  const [showOriginal, setShowOriginal] = useState(false);
  const [undoCount, setUndoCount] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [meta, setMeta] = useState<{ width: number; height: number; resized: boolean } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const closeBitmaps = () => {
      sourceBmpRef.current?.close();
      sourceBmpRef.current = null;
    };
    (async () => {
      try {
        const [sourceRes, cutoutRes] = await Promise.all([
          fetch(`/api/jobs/${jobId}/source`, { cache: "no-store" }),
          fetch(`/api/files/${jobId}/${encodeURIComponent(cutoutName)}`, { cache: "no-store" }),
        ]);
        if (!sourceRes.ok || !cutoutRes.ok) {
          const data = await (!sourceRes.ok ? sourceRes : cutoutRes).json().catch(() => ({})) as { error?: string };
          throw new Error(data.error || "无法载入修复素材，请刷新任务后重试");
        }
        const [sourceBmp, cutoutBmp] = await Promise.all([
          decodeBlob(await sourceRes.blob()),
          decodeBlob(await cutoutRes.blob()),
        ]);
        if (cancelled) {
          sourceBmp.close();
          cutoutBmp.close();
          return;
        }
        if (sourceBmp.width !== cutoutBmp.width || sourceBmp.height !== cutoutBmp.height) {
          sourceBmp.close();
          cutoutBmp.close();
          setPhase("error");
          setMessage("当前结果使用了统一画布，原图与抠图尺寸不同，暂不启用局部修复；请选择「保持原构图」重新生成。");
          return;
        }
        const pixels = sourceBmp.width * sourceBmp.height;
        const scale = Math.min(1, Math.sqrt(MAX_PIXELS / Math.max(1, pixels)));
        const width = Math.max(1, Math.round(sourceBmp.width * scale));
        const height = Math.max(1, Math.round(sourceBmp.height * scale));
        const temp = document.createElement("canvas");
        temp.width = width;
        temp.height = height;
        const tempCtx = temp.getContext("2d", { willReadFrequently: true })!;
        tempCtx.drawImage(sourceBmp, 0, 0, width, height);
        sourceDataRef.current = tempCtx.getImageData(0, 0, width, height);
        tempCtx.clearRect(0, 0, width, height);
        tempCtx.drawImage(cutoutBmp, 0, 0, width, height);
        const imageData = tempCtx.getImageData(0, 0, width, height);
        currentRef.current = imageData;
        initialAlphaRef.current = alphaSnapshot(imageData);
        historyRef.current = [];
        setUndoCount(0);
        sourceBmpRef.current = sourceBmp;
        cutoutBmp.close();

        setMeta({ width, height, resized: scale < 0.999 });
        setPhase("ready");
        setMessage(scale < 0.999
          ? `原图较大，修复画布已等比缩到 ${width}×${height}（约 400 万像素上限），下载结果也为此尺寸。`
          : "浏览器本地修复不会上传图片；导出 PNG 后原服务器结果保持不变。");
      } catch (e) {
        if (!cancelled) {
          setPhase("error");
          setMessage(e instanceof Error ? e.message : "无法载入修复素材");
        }
      }
    })();
    return () => {
      cancelled = true;
      closeBitmaps();
    };
  }, [jobId, cutoutName]);

  function redraw() {
    const canvas = canvasRef.current;
    const data = currentRef.current;
    const source = sourceBmpRef.current;
    if (!canvas || !data) return;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (showOriginal && source) {
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    } else {
      ctx.putImageData(data, 0, 0);
    }
  }

  useEffect(() => {
    if (phase !== "ready" || !meta) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (canvas.width !== meta.width) canvas.width = meta.width;
    if (canvas.height !== meta.height) canvas.height = meta.height;
    redraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showOriginal, phase, meta]);

  function pushHistory() {
    const data = currentRef.current;
    if (!data) return;
    historyRef.current.push(alphaSnapshot(data));
    if (historyRef.current.length > MAX_HISTORY) historyRef.current.shift();
    setUndoCount(historyRef.current.length);
  }

  function undo() {
    const data = currentRef.current;
    const snapshot = historyRef.current.pop();
    if (!data || !snapshot) return;
    for (let i = 0; i < snapshot.length; i++) data.data[i * 4 + 3] = snapshot[i]!;
    setUndoCount(historyRef.current.length);
    redraw();
    setMessage("已撤销上一步。");
  }

  function reset() {
    const data = currentRef.current;
    const initial = initialAlphaRef.current;
    if (!data || !initial) return;
    pushHistory();
    for (let i = 0; i < initial.length; i++) data.data[i * 4 + 3] = initial[i]!;
    redraw();
    setMessage("已恢复为 AI 自动抠图结果。");
  }

  function stamp(canvasX: number, canvasY: number, radius: number) {
    const data = currentRef.current;
    const source = sourceDataRef.current;
    if (!data || !source) return;
    const w = data.width;
    const h = data.height;
    const minX = Math.max(0, Math.floor(canvasX - radius));
    const maxX = Math.min(w - 1, Math.ceil(canvasX + radius));
    const minY = Math.max(0, Math.floor(canvasY - radius));
    const maxY = Math.min(h - 1, Math.ceil(canvasY + radius));
    const r2 = radius * radius;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const dx = x - canvasX;
        const dy = y - canvasY;
        const d2 = dx * dx + dy * dy;
        if (d2 > r2) continue;
        const falloff = Math.min(1, (1 - Math.sqrt(d2) / radius) * 1.7);
        if (falloff <= 0) continue;
        const pixel = (y * w + x) * 4;
        const alpha = data.data[pixel + 3]!;
        if (mode === "erase") {
          data.data[pixel + 3] = Math.round(alpha * (1 - falloff));
        } else {
          data.data[pixel] = Math.round(data.data[pixel]! + (source.data[pixel]! - data.data[pixel]!) * falloff);
          data.data[pixel + 1] = Math.round(data.data[pixel + 1]! + (source.data[pixel + 1]! - data.data[pixel + 1]!) * falloff);
          data.data[pixel + 2] = Math.round(data.data[pixel + 2]! + (source.data[pixel + 2]! - data.data[pixel + 2]!) * falloff);
          data.data[pixel + 3] = Math.round(alpha + (255 - alpha) * falloff);
        }
      }
    }
  }

  function paintSegment(from: { x: number; y: number }, to: { x: number; y: number }, radius: number) {
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    const steps = Math.max(1, Math.ceil(distance / Math.max(1, radius * 0.28)));
    for (let i = 1; i <= steps; i++) {
      stamp(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps, radius);
    }
  }

  function pointFromEvent(e: PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    const cssScale = canvas.width / Math.max(1, rect.width);
    return { x, y, radius: Math.max(1, (brushSize / 2) * cssScale) };
  }

  function onPointerDown(e: PointerEvent<HTMLCanvasElement>) {
    if (phase !== "ready" || showOriginal) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // 个别浏览器在指针已释放时抛错，不影响后续绘制。
    }
    pushHistory();
    paintingRef.current = true;
    const p = pointFromEvent(e);
    lastPointRef.current = { x: p.x, y: p.y };
    stamp(p.x, p.y, p.radius);
    redraw();
  }

  function onPointerMove(e: PointerEvent<HTMLCanvasElement>) {
    if (!paintingRef.current || showOriginal) return;
    const p = pointFromEvent(e);
    const last = lastPointRef.current ?? { x: p.x, y: p.y };
    paintSegment(last, { x: p.x, y: p.y }, p.radius);
    lastPointRef.current = { x: p.x, y: p.y };
    redraw();
  }

  function stopPainting() {
    paintingRef.current = false;
    lastPointRef.current = null;
  }

  async function exportPng() {
    const data = currentRef.current;
    if (!data || exporting) return;
    setExporting(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = data.width;
      canvas.height = data.height;
      canvas.getContext("2d")!.putImageData(data, 0, 0);
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => b ? resolve(b) : reject(new Error("PNG 导出失败")), "image/png");
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${cutoutName.replace(/\.png$/i, "")}_局部修复.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setMessage("已在本机生成并下载修复后的 PNG。");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "导出失败");
    } finally {
      setExporting(false);
    }
  }

  const checker = {
    backgroundColor: "#ffffff",
    backgroundImage:
      "linear-gradient(45deg,#e2e8f0 25%,transparent 25%),linear-gradient(-45deg,#e2e8f0 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#e2e8f0 75%),linear-gradient(-45deg,transparent 75%,#e2e8f0 75%)",
    backgroundSize: "18px 18px",
    backgroundPosition: "0 0,0 9px,9px -9px,-9px 0",
  };

  return (
    <div className="rounded-xl border border-sky-200/80 bg-sky-50/40 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-[14px] font-semibold text-slate-900">局部擦除 / 恢复（浏览器本地）</h3>
          <p className="mt-0.5 text-[12.5px] text-slate-500">擦除残留背景，或用「恢复」找回被误删的主体边缘。不会上传到服务器。</p>
        </div>
        {meta && <span className="text-[12px] tabular-nums text-slate-400">{meta.width}×{meta.height}px</span>}
      </div>

      {phase === "loading" ? (
        <div className="mt-4 h-56 animate-pulse rounded-xl bg-white/80" />
      ) : phase === "error" ? (
        <p className="mt-3 rounded-xl bg-amber-50 p-3 text-[13px] text-amber-900">{message}</p>
      ) : (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => { setMode("erase"); setShowOriginal(false); }}
              aria-pressed={mode === "erase"}
              className={`h-9 rounded-lg px-3.5 text-[13px] font-medium ${mode === "erase" ? "bg-sky-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}
            >
              擦除背景
            </button>
            <button
              type="button"
              onClick={() => { setMode("restore"); setShowOriginal(false); }}
              aria-pressed={mode === "restore"}
              className={`h-9 rounded-lg px-3.5 text-[13px] font-medium ${mode === "restore" ? "bg-sky-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}
            >
              恢复主体
            </button>
            <label className="flex items-center gap-2 text-[12.5px] text-slate-600">
              画笔
              <input
                type="range"
                min={8}
                max={90}
                value={brushSize}
                onChange={(e) => setBrushSize(Number(e.target.value))}
                className="w-24 accent-sky-600"
              />
              <span className="w-8 tabular-nums">{brushSize}</span>
            </label>
            <button
              type="button"
              onClick={() => setShowOriginal((v) => !v)}
              className={`h-9 rounded-lg px-3 text-[13px] font-medium ${showOriginal ? "bg-amber-500 text-white" : "border border-slate-200 bg-white text-slate-600"}`}
            >
              {showOriginal ? "返回修复结果" : "查看原图"}
            </button>
            <button
              type="button"
              disabled={undoCount === 0 || showOriginal}
              onClick={undo}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-[13px] text-slate-600 disabled:opacity-40"
            >
              撤销
            </button>
            <button
              type="button"
              disabled={showOriginal}
              onClick={reset}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-[13px] text-slate-600 disabled:opacity-40"
            >
              重置自动结果
            </button>
          </div>

          <div className="flex justify-center overflow-hidden rounded-xl border border-slate-200" style={checker}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <canvas
              ref={canvasRef}
              aria-label="抠图局部修复画布"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={stopPainting}
              onPointerCancel={stopPainting}
              onLostPointerCapture={stopPainting}
              className={`block h-auto w-auto max-h-[560px] max-w-full touch-none select-none ${showOriginal ? "cursor-default" : "cursor-crosshair"}`}
              style={{ maxWidth: "min(100%, 720px)" }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p role="status" className="text-[12.5px] leading-[1.6] text-slate-600">{message}</p>
            <button
              type="button"
              onClick={() => void exportPng()}
              disabled={exporting || showOriginal}
              className="inline-flex h-10 shrink-0 items-center rounded-xl bg-sky-600 px-5 text-[13.5px] font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
            >
              {exporting ? "导出中…" : "下载修复后的 PNG"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
