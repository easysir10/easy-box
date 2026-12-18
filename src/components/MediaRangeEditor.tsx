"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export type RangeValue = { start: string; end: string };

type Props = {
  kind: "audio" | "video";
  file: File;
  value: RangeValue;
  /** true = 可留空表示整段（如 GIF 制作） */
  optional?: boolean;
  onChange: (v: RangeValue) => void;
};

const MIN_LEN = 0.2;
const DECODE_LIMIT = 120 * 1024 * 1024;

function fmt(s: number): string {
  if (!Number.isFinite(s)) return "0:00";
  const m = Math.floor(s / 60);
  const sec = s - m * 60;
  return `${m}:${sec < 10 ? "0" : ""}${sec.toFixed(1)}`;
}

function num(v: string): number | null {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export default function MediaRangeEditor({ kind, file, value, optional, onChange }: Props) {
  const url = useMemo(() => URL.createObjectURL(file), [file]);
  // StrictMode 下挂载 cleanup 会先执行一次，不能在 cleanup 里回收当前 URL；
  // 改为「创建新 URL 时回收上一个」，组件卸载时的最后一个 URL 交给浏览器页面回收
  const prevUrlRef = useRef<string | null>(null);
  useEffect(() => {
    const prev = prevUrlRef.current;
    if (prev && prev !== url) URL.revokeObjectURL(prev);
    prevUrlRef.current = url;
  }, [url]);

  const mediaRef = useRef<HTMLMediaElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const stopAtRef = useRef<number | null>(null);
  const loopRef = useRef(false);
  const dragRef = useRef<{ mode: "start" | "end" | "new"; anchor: number } | null>(null);
  const movedRef = useRef(false);
  const peaksRef = useRef<number[] | null>(null);

  const [duration, setDuration] = useState(0);
  const [loopSel, setLoopSel] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [decodeError, setDecodeError] = useState("");

  const startN = num(value.start);
  const endN = num(value.end);
  // 留空/非法值回退到整段
  const sel: [number, number] = useMemo(() => {
    const s = startN !== null && startN >= 0 ? startN : 0;
    const eRaw = endN !== null && endN > s ? endN : duration;
    return [s, Math.min(eRaw, duration || Infinity)];
  }, [startN, endN, duration]);

  const stopRaf = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(
    () => () => {
      stopRaf();
    },
    [stopRaf]
  );

  const drawWave = useCallback(() => {
    const canvas = canvasRef.current;
    const peaks = peaksRef.current;
    if (!canvas || !peaks || !duration) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== Math.floor(w * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const [s, e] = sel;
    const barW = 2;
    const gap = 1;
    const bars = Math.floor(w / (barW + gap));
    const step = peaks.length / bars;
    for (let i = 0; i < bars; i++) {
      const t = ((i + 0.5) / bars) * duration;
      const inSel = t >= s && t <= e;
      const v = peaks[Math.floor(i * step)] ?? 0;
      const bh = Math.max(2, v * h * 0.9);
      ctx.fillStyle = inSel ? "#0ea5e9" : "#cbd5e1";
      ctx.fillRect(i * (barW + gap), (h - bh) / 2, barW, bh);
    }
    // 选区边界线
    for (const t of [s, e]) {
      const x = (t / duration) * w;
      ctx.fillStyle = "#0284c7";
      ctx.fillRect(x - 1, 0, 2, h);
    }
  }, [duration, sel]);

  const drawWaveRef = useRef(drawWave);
  useEffect(() => {
    drawWaveRef.current = drawWave;
  }, [drawWave]);

  useEffect(() => {
    drawWave();
    const onResize = () => drawWave();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [drawWave]);

  // 音频解码出波形峰值（只在文件变化时执行一次，不随选区变化重复解码）
  useEffect(() => {
    peaksRef.current = null;
    setDecodeError("");
    if (kind !== "audio" || file.size > DECODE_LIMIT) return;
    let cancelled = false;
    (async () => {
      try {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AC();
        const buf = await ctx.decodeAudioData(await file.arrayBuffer());
        if (cancelled) {
          void ctx.close();
          return;
        }
        const ch = buf.getChannelData(0);
        const buckets = 1200;
        const step = Math.max(1, Math.floor(ch.length / buckets));
        const peaks: number[] = [];
        for (let i = 0; i < buckets; i++) {
          let max = 0;
          const from = i * step;
          for (let j = from; j < from + step && j < ch.length; j++) {
            const a = Math.abs(ch[j]!);
            if (a > max) max = a;
          }
          peaks.push(max);
        }
        peaksRef.current = peaks;
        void ctx.close();
        if (!cancelled) drawWaveRef.current();
      } catch {
        if (!cancelled) setDecodeError("浏览器无法解码该音频格式，请直接试听或手动输入秒数");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [file, kind]);

  const onLoadedMetadata = () => {
    const m = mediaRef.current;
    if (m && Number.isFinite(m.duration) && m.duration > 0) {
      setDuration(m.duration);
      // 必填选段的工具（音频/视频剪辑）：结束时间未填时默认取整段，避免提交被必填校验卡住
      if (!optional && num(value.end) === null && m.duration > 0) {
        onChange({ start: String(startN ?? 0), end: String(Number(m.duration.toFixed(2))) });
      }
    }
  };

  const playSelection = () => {
    const m = mediaRef.current;
    if (!m || !duration) return;
    m.currentTime = sel[0];
    stopAtRef.current = sel[1];
    void m.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    stopRaf();
    const tick = () => {
      const cur = mediaRef.current;
      if (!cur) return;
      if (stopAtRef.current !== null && cur.currentTime >= stopAtRef.current) {
        if (loopRef.current) {
          cur.currentTime = sel[0];
        } else {
          cur.pause();
          setPlaying(false);
          stopAtRef.current = null;
          rafRef.current = null;
          return;
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const stopPlayback = () => {
    mediaRef.current?.pause();
    setPlaying(false);
    stopAtRef.current = null;
    stopRaf();
  };

  const toggleLoop = () => {
    const next = !loopSel;
    setLoopSel(next);
    loopRef.current = next;
    if (next && !playing) playSelection();
  };

  const commit = (s: number, e: number) => {
    const start = Math.max(0, Math.min(s, duration - MIN_LEN));
    const end = Math.max(start + MIN_LEN, Math.min(e, duration));
    onChange({ start: String(Number(start.toFixed(2))), end: String(Number(end.toFixed(2))) });
  };

  const posFromEvent = (e: React.PointerEvent): number => {
    const rect = trackRef.current!.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    return ratio * duration;
  };

  const onTrackDown = (e: React.PointerEvent) => {
    if (!duration) return;
    e.preventDefault();
    movedRef.current = false;
    trackRef.current?.setPointerCapture(e.pointerId);
    const t = posFromEvent(e);
    const startPx = (sel[0] / duration) * (trackRef.current!.clientWidth);
    const endPx = (sel[1] / duration) * (trackRef.current!.clientWidth);
    const x = (t / duration) * trackRef.current!.clientWidth;
    if (Math.abs(x - startPx) <= 10) {
      dragRef.current = { mode: "start", anchor: sel[1] };
    } else if (Math.abs(x - endPx) <= 10) {
      dragRef.current = { mode: "end", anchor: sel[0] };
    } else {
      dragRef.current = { mode: "new", anchor: t };
      commit(t, t + MIN_LEN);
    }
  };

  const onTrackMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || !duration) return;
    movedRef.current = true;
    const t = posFromEvent(e);
    if (drag.mode === "start") commit(Math.min(t, drag.anchor - MIN_LEN), drag.anchor);
    else if (drag.mode === "end") commit(drag.anchor, Math.max(t, drag.anchor + MIN_LEN));
    else commit(Math.min(drag.anchor, t), Math.max(drag.anchor, t) + MIN_LEN);
  };

  const onTrackUp = () => {
    dragRef.current = null;
  };

  const seekFromTrack = (e: React.MouseEvent) => {
    // 拖拽结束后紧随的 click 不当作定位；单击空白处把播放头跳到该位置
    const m = mediaRef.current;
    if (movedRef.current) {
      movedRef.current = false;
      return;
    }
    if (m && duration) {
      const t = posFromEvent(e as unknown as React.PointerEvent);
      if (t < sel[0] || t > sel[1]) {
        m.currentTime = t;
        stopAtRef.current = null;
      }
    }
  };

  const resetToFull = () => {
    stopPlayback();
    onChange({ start: "", end: "" });
  };

  const selActive = optional ? Boolean(value.start || value.end) : true;
  const trackPct = (t: number) => (duration ? `${(t / duration) * 100}%` : "0%");

  return (
    <div className="rounded-xl border border-sky-200/70 bg-sky-50/40 p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-[13px] font-medium text-slate-600">
          {kind === "audio" ? "音轨选段" : "视频选段"}
          <span className="ml-2 text-[12px] font-normal text-slate-400">拖动两端手柄调整范围，点播放试听选段</span>
        </span>
        {optional && selActive && (
          <button type="button" onClick={resetToFull} className="text-[12px] text-sky-600 hover:underline">
            恢复整段
          </button>
        )}
      </div>

      {kind === "video" && (
        <video
          ref={(el) => {
            mediaRef.current = el;
          }}
          src={url}
          controls={!playing}
          onLoadedMetadata={onLoadedMetadata}
          onPause={() => setPlaying(false)}
          className="mb-3 max-h-60 w-full rounded-lg bg-black"
        />
      )}
      {kind === "audio" && (
        <audio
          ref={(el) => {
            mediaRef.current = el;
          }}
          src={url}
          controls
          onLoadedMetadata={onLoadedMetadata}
          onPause={() => setPlaying(false)}
          className="mb-3 w-full"
        />
      )}

      {kind === "audio" && !decodeError && (
        <canvas
          ref={canvasRef}
          className="h-20 w-full cursor-ew-resize touch-none select-none rounded-lg bg-white/70"
        />
      )}
      {kind === "audio" && decodeError && (
        <p className="mb-2 text-[12px] text-amber-600">{decodeError}</p>
      )}

      {/* 选区轨道：音频在波形下方叠加统一拖拽轨道，视频为时间轴 */}
      <div
        ref={trackRef}
        onPointerDown={onTrackDown}
        onPointerMove={onTrackMove}
        onPointerUp={onTrackUp}
        onPointerCancel={onTrackUp}
        onClick={seekFromTrack}
        className="relative mt-1 h-9 cursor-ew-resize touch-none select-none rounded-lg bg-slate-100/90"
      >
        <div
          className="absolute inset-y-0 border-x-2 border-sky-500 bg-sky-500/15"
          style={{ left: trackPct(sel[0]), width: trackPct(Math.max(0, sel[1] - sel[0])) }}
        />
        <div className="absolute inset-y-1 w-1.5 -translate-x-1/2 rounded-full bg-sky-500" style={{ left: trackPct(sel[0]) }} />
        <div className="absolute inset-y-1 w-1.5 -translate-x-1/2 rounded-full bg-sky-500" style={{ left: trackPct(sel[1]) }} />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[12.5px] tabular-nums text-slate-500">
          {optional && !selActive ? (
            <>使用整段（{fmt(duration)}）</>
          ) : (
            <>
              选段 {fmt(sel[0])} → {fmt(sel[1])}
              {duration ? `（共 ${fmt(Math.max(0, sel[1] - sel[0]))}）` : ""}
            </>
          )}
        </span>
        <div className="flex items-center gap-2">
          {playing ? (
            <button
              type="button"
              onClick={stopPlayback}
              className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-[12.5px] font-medium text-slate-600 transition hover:border-sky-300 hover:text-sky-600"
            >
              停止
            </button>
          ) : (
            <button
              type="button"
              onClick={playSelection}
              disabled={!duration}
              className="h-8 rounded-lg bg-sky-500 px-3 text-[12.5px] font-medium text-white transition hover:bg-sky-600 disabled:opacity-40"
            >
              ▶ 播放选段
            </button>
          )}
          <button
            type="button"
            onClick={toggleLoop}
            className={`h-8 rounded-lg border px-3 text-[12.5px] font-medium transition ${
              loopSel ? "border-sky-400 bg-sky-50 text-sky-700" : "border-slate-200 bg-white text-slate-500 hover:border-sky-300"
            }`}
          >
            循环
          </button>
        </div>
      </div>

      <div className="mt-2.5 flex items-center gap-2 text-[12px] text-slate-400">
        <span>手动微调</span>
        <input
          type="number"
          step="0.1"
          min={0}
          value={value.start}
          onChange={(e) => onChange({ ...value, start: e.target.value })}
          className="h-7 w-20 rounded-md border border-slate-200 bg-white px-2 tabular-nums text-slate-700 outline-none focus:border-sky-400"
          placeholder={optional ? "开头" : "0"}
        />
        <span>→</span>
        <input
          type="number"
          step="0.1"
          min={0}
          value={value.end}
          onChange={(e) => onChange({ ...value, end: e.target.value })}
          className="h-7 w-20 rounded-md border border-slate-200 bg-white px-2 tabular-nums text-slate-700 outline-none focus:border-sky-400"
          placeholder={optional ? "结尾" : "秒"}
        />
        <span>秒</span>
      </div>
    </div>
  );
}
