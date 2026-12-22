"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { ParamDef, ToolDef } from "@/lib/pricing";
import { HEIC_UNSUPPORTED_TOOLS, nextToolsForFile, ONLINE_PURCHASE_ENABLED, unlockActionLabel } from "@/lib/pricing";
import MediaRangeEditor, { type RangeValue } from "./MediaRangeEditor";
import ToolPreview, { PREVIEW_TOOLS } from "./ToolPreview";
import ToolIcon, { getCategoryTheme } from "@/components/ToolIcon";
import CardRedeemBox from "@/components/CardRedeemBox";
import { checkRequest, reusableFiles, type ResultFile } from "@/lib/jobRules";
import ContinueResult from "./ContinueResult";
import ToolTemplates, { rememberSuccess } from "./ToolTemplates";
import { trackClientEvent } from "@/lib/analyticsClient";
import { clearUploadResume, uploadFileInChunks } from "@/lib/chunkUploadClient";
import MattingEditor from "./MattingEditor";
import { quoteTool } from "@/lib/quote";

/** 需要拖拽选段能力的工具：交互式编辑器替代手填秒数 */
const RANGE_TOOLS: Record<string, { kind: "audio" | "video"; optional: boolean }> = {
  "audio-cut": { kind: "audio", optional: false },
  "video-cut": { kind: "video", optional: false },
  "gif-maker": { kind: "video", optional: true },
};

/** 文本型免费预览工具：页内直接展示文本（免费=截断版，解锁=全文） */
const TEXT_PREVIEW: Record<string, { previewFile: string; fullFile: string }> = {
  ocr: { previewFile: "识别结果_预览.txt", fullFile: "识别结果.txt" },
  "video-subtitle": { previewFile: "字幕_预览.txt", fullFile: "字幕全文.txt" },
};

const PLAYABLE_AUDIO = /\.(mp3|m4a|wav|ogg|flac|aac|opus|weba)$/i;
const PLAYABLE_VIDEO = /\.(mp4|m4v|webm|mov)$/i;
const VIDEO_FILE = /\.(mp4|mov|mkv|avi|webm|flv|wmv|ts|m4v|3gp|mpg|mpeg)$/i;

type LockedOutput = { name: string; size: number };

type JobState = {
  id: string;
  status: "queued" | "processing" | "done" | "failed";
  error?: string;
  bonus?: number;
  outputs: { name: string; size: number }[];
  expired?: boolean;
  previewFree?: boolean;
  unlockCost?: number;
  unlocked?: boolean;
  lockedOutputs?: LockedOutput[];
};

type UserInfo = { id: number; username: string; points: number; isTrial?: boolean };

type HistoryJob = {
  hasFiles: boolean;
  id: string;
  status: JobState["status"];
  error?: string;
  outputs: JobState["outputs"];
  createdAt: number;
  finishedAt?: number;
  expired?: boolean;
  previewFree?: boolean;
  unlockCost?: number;
  unlocked?: boolean;
  lockedOutputs?: LockedOutput[];
};

function SaveHint({ id, name }: { id: string; name: string }) {
  if (/\.zip$/i.test(name)) return <p className="mt-1 text-xs text-slate-600 sm:hidden">下载后在手机「文件」中打开并解压。</p>;
  if (!/\.(png|jpe?g|webp)$/i.test(name)) return null;
  return (
    <a href={`/api/files/${id}/${encodeURIComponent(name)}?view=1`} target="_blank" rel="noopener"
      className="inline-flex min-h-11 items-center px-2 text-sm text-sky-700 underline sm:hidden">
      打开图片，长按保存到相册
    </a>
  );
}

function fmtSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export default function ToolRunner({ tool }: { tool: ToolDef }) {
  const [params, setParams] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const p of tool.params) init[p.key] = String(p.default);
    return init;
  });
  const [previewHints, setPreviewHints] = useState<Record<string, string>>({});
  const handlePreviewHints = useCallback((next: Record<string, string>) => {
    setPreviewHints(next);
  }, []);
  const [files, setFiles] = useState<File[]>([]);
  const [source, setSource] = useState<{ id: string; files: ResultFile[]; retry?: boolean } | null>(null);
  const [notice, setNotice] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const upload = useRef<XMLHttpRequest | null>(null);
  const chunkAbort = useRef<AbortController | null>(null);
  const [submittedBytes, setSubmittedBytes] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [job, setJob] = useState<JobState | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [user, setUser] = useState<UserInfo | null | undefined>(undefined);
  const [taskBonus, setTaskBonus] = useState(0);
  const [history, setHistory] = useState<HistoryJob[] | null>(null);
  const [deleting, setDeleting] = useState("");
  const [unlocking, setUnlocking] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const theme = getCategoryTheme(tool.category);

  // 选段编辑器：单文件且属于配置的工具时启用
  const rangeTool = RANGE_TOOLS[tool.id];
  const rangeFile =
    rangeTool && files.length === 1 && (rangeTool.kind === "audio" || VIDEO_FILE.test(files[0]!.name))
      ? files[0]!
      : null;
  const rangeValue: RangeValue = { start: params.start ?? "", end: params.end ?? "" };
  const onRangeChange = useCallback(
    (v: RangeValue) => setParams((prev) => ({ ...prev, start: v.start, end: v.end })),
    []
  );

  // 非选段工具的媒体试听/预览（仅本机播放，不上传）
  const previewFile = !rangeFile ? files[0] ?? null : null;
  const previewKind = previewFile
    ? PLAYABLE_AUDIO.test(previewFile.name)
      ? "audio"
      : PLAYABLE_VIDEO.test(previewFile.name)
        ? "video"
        : null
    : null;
  const previewUrl = useMemo(
    () => (previewFile && previewKind ? URL.createObjectURL(previewFile) : null),
    [previewFile, previewKind]
  );
  // 同 MediaRangeEditor：换新回收旧，不做卸载即回收（StrictMode 双挂载会误杀）
  const prevPreviewRef = useRef<string | null>(null);
  useEffect(() => {
    const prev = prevPreviewRef.current;
    if (prev && prev !== previewUrl) URL.revokeObjectURL(prev);
    prevPreviewRef.current = previewUrl;
  }, [previewUrl]);

  // 图片工具的文件缩略图（本机 objectURL；移除/清空时回收，卸载交给页面回收）
  const [thumbMap] = useState(() => new Map<File, string>());
  const showThumbs = tool.accept.startsWith("image/");
  const revokeThumb = (f: File) => {
    const u = thumbMap.get(f);
    if (u) {
      URL.revokeObjectURL(u);
      thumbMap.delete(f);
    }
  };
  const thumbFor = (f: File): string | null => {
    if (!showThumbs) return null;
    let u = thumbMap.get(f);
    if (!u) {
      u = URL.createObjectURL(f);
      thumbMap.set(f, u);
    }
    return u;
  };

  const loadUser = useCallback(async () => {
    try {
      const r = await fetch("/api/auth/me");
      const d = (await r.json()) as { user: UserInfo | null; taskBonus?: number };
      setUser(d.user);
      if (typeof d.taskBonus === "number") setTaskBonus(d.taskBonus);
    } catch {
      // ignore network error
    }
  }, []);

  useEffect(() => {
    if (tool.id === "image-matting" && new URLSearchParams(location.search).get("scene") === "product") {
      setParams(prev => ({ ...prev, canvas: "800", bg: "white" }));
    }
  }, [tool.id]);

  useEffect(() => {
    loadUser();
    const h = () => loadUser();
    window.addEventListener("tb:refresh", h);
    return () => {
      window.removeEventListener("tb:refresh", h);
      if (pollRef.current) clearInterval(pollRef.current);
      if (tickRef.current) clearInterval(tickRef.current);
    };
  }, [loadUser]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const preset: Record<string, string> = {};
    for (const p of tool.params) {
      const raw = params.get(p.key);
      if (raw === null) continue;
      if (p.options && !p.options.some((o) => String(o.value) === raw)) continue;
      preset[p.key] = raw;
    }
    if (Object.keys(preset).length > 0) setParams((prev) => ({ ...prev, ...preset }));
    try {
      const recent = JSON.parse(localStorage.getItem("tb:recent") || "[]") as string[];
      localStorage.setItem("tb:recent", JSON.stringify([tool.id, ...recent.filter(id => id !== tool.id)].slice(0, 6)));
    } catch { /* 允许关闭存储 */ }
    const fromJob = params.get("fromJob");
    if (!fromJob) return;
    let alive = true;
    fetch(`/api/jobs/${encodeURIComponent(fromJob)}`)
      .then(async (r) => {
        if (!r.ok) throw new Error();
        const prior = await r.json() as JobState & { tool: string; retry?: { files: ResultFile[]; params: Record<string, string> } };
        if (!alive) return;
        if (prior.retry && params.has("retry") && prior.tool === tool.id) {
          setParams(prev => ({ ...prev, ...prior.retry!.params }));
          setSource({ id: prior.id, files: prior.retry.files, retry: true });
          return;
        }
        const available = reusableFiles(prior);
        const pick = params.get("pick");
        const chosen = pick === "all" ? available : available.filter((f, i) =>
          pick === null ? f.name === params.get("file") : i === Number(pick));
        if (!chosen.length || chosen.some(f => !nextToolsForFile(f.name, prior.tool).some(t => t.id === tool.id))) throw new Error();
        if (!alive) return;
        setSource({ id: prior.id, files: chosen });
      })
      .catch(() => {
        if (alive) setErr("无法载入上一任务的结果，请重新上传文件");
      });
    return () => {
      alive = false;
    };
  }, [tool.id]);

  const loadHistory = useCallback(async () => {
    try {
      const r = await fetch(`/api/jobs?tool=${encodeURIComponent(tool.id)}&limit=8`);
      if (!r.ok) {
        if (r.status === 401) setHistory([]);
        return;
      }
      const d = (await r.json()) as { jobs?: HistoryJob[] };
      setHistory(d.jobs ?? []);
    } catch {
      // ignore network error
    }
  }, [tool.id]);

  useEffect(() => {
    if (user === undefined) return;
    loadHistory();
  }, [user, loadHistory]);

  const hasPendingHistory = history?.some((j) => j.status === "queued" || j.status === "processing") ?? false;
  useEffect(() => {
    if (!hasPendingHistory) return;
    const t = setInterval(() => void loadHistory(), 4000);
    return () => clearInterval(t);
  }, [hasPendingHistory, loadHistory]);

  const visible = (p: ParamDef) => !p.showIf || params[p.showIf.key] === p.showIf.equals;

  function pickFiles(list: FileList | null) {
    if (!list || list.length === 0) return;
    const incoming = Array.from(list);
    let accepted = 0;
    const maxBytes = tool.maxSizeMB * 1024 * 1024;
    const maxTotalMB = tool.maxTotalMB ?? tool.maxSizeMB;
    const reasons: string[] = [];

    const oversized = incoming.filter((f) => f.size > maxBytes);
    if (oversized.length > 0) {
      reasons.push(`${oversized.length} 个文件超过单文件 ${tool.maxSizeMB}MB`);
    }
    let pool = incoming.filter((f) => f.size > 0 && f.size <= maxBytes);

    if (HEIC_UNSUPPORTED_TOOLS.has(tool.id)) {
      const heic = pool.filter((f) => /\.(heic|heif)$/i.test(f.name));
      pool = pool.filter((f) => !/\.(heic|heif)$/i.test(f.name));
      if (heic.length > 0) {
        reasons.push(`不支持 iPhone HEIC 格式，已忽略 ${heic.length} 个，请转为 JPG 后上传`);
      }
    }

    if (pool.length > 0) {
      setPreviewHints({});
      if (!tool.multiple) {
        setFiles(pool.slice(0, 1));
        accepted = Math.min(1, pool.length);
      } else {
        const maxTotalBytes = maxTotalMB * 1024 * 1024;
        const kept = [...files];
        let total = files.reduce((s, f) => s + f.size, 0);
        let dropped = 0;
        for (const f of pool) {
          if (kept.length < tool.maxFiles && total + f.size <= maxTotalBytes) {
            kept.push(f);
            total += f.size;
          } else {
            dropped++;
          }
        }
        setFiles(kept);
        accepted = kept.length - files.length;
        if (dropped > 0) {
          reasons.push(`超出「最多 ${tool.maxFiles} 个 / 总大小 ≤ ${maxTotalMB}MB」限制，已忽略 ${dropped} 个`);
        }
      }
    }

    if (accepted > 0) {
      trackClientEvent("file_selected", {
        path: `/tools/${tool.id}`,
        tool: tool.id,
        meta: { count: accepted },
      });
    }
    setErr(reasons.join("；"));
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function removeFile(index: number) {
    setFiles((prev) => {
      const removed = prev[index];
      if (removed) revokeThumb(removed);
      return prev.filter((_, i) => i !== index);
    });
  }

  function moveFile(index: number, delta: -1 | 1) {
    setFiles((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item!);
      return next;
    });
  }

  function clearThumbs() {
    thumbMap.forEach((u) => URL.revokeObjectURL(u));
    thumbMap.clear();
  }

  function resetAll() {
    setSource(null);
    setFiles([]);
    setPreviewHints({});
    clearThumbs();
    setJob(null);
    setErr("");
    setElapsed(0);
  }

  function deleteButton(id: string) {
    return (
      <button type="button" disabled={!!deleting || unlocking} onClick={async () => {
        if (!window.confirm("永久删除本次任务的服务器原文件、预览和全部结果？删除后不可恢复，保留任务及点数记录，不退点。")) return;
        setDeleting(id);
        try {
          const r = await fetch(`/api/jobs/${id}`, { method: "DELETE" });
          if (!r.ok) throw new Error();
          if (job?.id === id) resetAll();
          setHistory((items) => items?.filter((h) => h.id !== id) ?? null);
          await loadHistory();
        } catch {
          window.alert("删除未完成，请刷新任务记录后重试。");
        } finally {
          setDeleting("");
        }
      }} className="min-h-11 px-2 text-sm text-red-700 hover:underline disabled:opacity-50">
        {deleting === id ? "删除中…" : "删除服务器文件"}
      </button>
    );
  }

  async function submit() {
    if (submitting || !inputs.length || issue) return;
    setSubmitting(true);
    setErr("");
    setNotice("");
    try {
      if (effectiveCost > 0) {
        const me = await fetch("/api/auth/me", { cache: "no-store" });
        if (!me.ok) throw new Error("无法确认余额，请重试");
        const current = (await me.json()).user as UserInfo | null;
        setUser(current);
        if (!current || current.id !== user?.id || current.points < effectiveCost) {
          throw new Error("账号已变化或点数不足，请核对后再提交，文件尚未上传");
        }
      }
      for (const p of tool.params) {
        if (visible(p) && p.required && !String(params[p.key] ?? "").trim()) {
          throw new Error(`请填写「${p.label}」`);
        }
      }
      const uploadIds: string[] = [];
      const uploadTotal = files.reduce((sum, f) => sum + f.size, 0);
      if (files.length > 0) {
        chunkAbort.current = new AbortController();
        let uploadedBefore = 0;
        setProgress(0);
        for (const file of files) {
          const result = await uploadFileInChunks(file, {
            tool: tool.id,
            fileCount: files.length,
            totalBytes: uploadTotal,
            signal: chunkAbort.current.signal,
            onProgress: (loaded) => {
              const pct = uploadTotal > 0
                ? Math.min(99, Math.floor(((uploadedBefore + loaded) * 100) / uploadTotal))
                : 99;
              setProgress(pct);
            },
          });
          uploadIds.push(result.uploadId);
          if (result.resumed) setNotice(`已从上次中断处继续上传：${file.name}`);
          uploadedBefore += file.size;
        }
        setProgress(100);
      }
      const fd = new FormData();
      fd.set("tool", tool.id);
      fd.set("params", JSON.stringify({ ...params, ...previewHints }));
      if (source) {
        fd.set("fromJob", source.id);
        if (source.retry) fd.set("retry", "1");
        for (const f of source.files) fd.append("sourceName", f.name);
      }
      if (uploadIds.length > 0) fd.set("uploadIds", JSON.stringify(uploadIds));
      const id = await new Promise<string>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        upload.current = xhr;
        xhr.open("POST", "/api/jobs");
        xhr.responseType = "json";
        xhr.upload.onprogress = e => {
          if (uploadIds.length === 0 && e.lengthComputable) {
            setProgress(Math.floor(e.loaded * 100 / e.total));
          }
        };
        xhr.onload = () => xhr.status === 200 && xhr.response?.jobId ? resolve(xhr.response.jobId)
          : reject(new Error(xhr.response?.error || "提交失败，请查看任务中心"));
        xhr.onabort = () => reject(new Error("已停止上传，请在任务中心确认提交状态"));
        xhr.onerror = () => reject(new Error("网络中断，请先在任务中心核对，避免重复扣费"));
        setProgress(0);
        xhr.send(fd);
      });
      for (const file of files) clearUploadResume(tool.id, file);
      setSubmittedBytes(totalBytes);
      startPolling(id);
      void loadUser();
      window.dispatchEvent(new Event("tb:refresh"));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "提交失败");
      setSubmitting(false);
    } finally {
      setProgress(null);
      upload.current = null;
      chunkAbort.current = null;
    }
  }

  function startPolling(jobId: string) {
    setJob({ id: jobId, status: "queued", outputs: [] });
    setElapsed(0);
    if (tickRef.current) clearInterval(tickRef.current);
    tickRef.current = setInterval(() => setElapsed((s) => s + 1), 1000);
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const r = await fetch(`/api/jobs/${jobId}`);
        if (!r.ok) return;
        const d = (await r.json()) as JobState;
        if (d.status === "done") rememberSuccess(tool, params);
        setJob(d);
        if (d.status === "done" || d.status === "failed") {
          if (pollRef.current) clearInterval(pollRef.current);
          if (tickRef.current) clearInterval(tickRef.current);
          setSubmitting(false);
          window.dispatchEvent(new Event("tb:refresh"));
          void loadHistory();
        }
      } catch {
        // 网络抖动时忽略本轮，下一轮继续轮询
      }
    }, 1500);
  }

  const fetchJob = useCallback(async (jobId: string) => {
    try {
      const r = await fetch(`/api/jobs/${jobId}`);
      if (!r.ok) return;
      setJob((await r.json()) as JobState);
    } catch {
      // ignore network error
    }
  }, []);

  async function unlock(jobId: string) {
    if (unlocking) return;
    setUnlocking(true);
    setErr("");
    try {
      const r = await fetch(`/api/jobs/${jobId}/unlock`, { method: "POST" });
      const d = (await r.json()) as { unlocked?: boolean; error?: string };
      if (!r.ok || !d.unlocked) throw new Error(d.error || "解锁失败");
      await fetchJob(jobId);
      void loadHistory();
      window.dispatchEvent(new Event("tb:refresh"));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "解锁失败");
    } finally {
      setUnlocking(false);
    }
  }

  const busy = job !== null && (job.status === "queued" || job.status === "processing");
  const inputs = [...(source?.files ?? []), ...files];
  const totalBytes = inputs.reduce((sum, f) => sum + f.size, 0);
  const quote = quoteTool(tool, { fileCount: Math.max(1, inputs.length), totalBytes, params });
  const effectiveCost = quote.charge;
  const issue = checkRequest(tool, params, inputs.map(f => f.size)) ||
    (inputs.length > tool.maxFiles || totalBytes > (tool.maxTotalMB ?? tool.maxSizeMB) * 1048576 ? "文件数量或体积超限" : "");
  const blocked = effectiveCost > 0 && (!user || user.points < effectiveCost);
  const resultImage = job?.outputs.find(o => /\.(png|jpe?g|webp)$/i.test(o.name));
  const insufficientPoints = user !== undefined && user !== null && user.points < effectiveCost;
  const mattingPng = tool.id === "image-matting" && job?.unlocked
    ? job.lockedOutputs?.find((o) => /\.png$/i.test(o.name))
    : undefined;
  const hasParams = tool.params.length > 0;
  const isParamsModified = tool.params.some(
    (p) => (params[p.key] ?? "") !== String(p.default)
  );

  function resetParams() {
    const init: Record<string, string> = {};
    for (const p of tool.params) init[p.key] = String(p.default);
    setParams(init);
  }

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <nav aria-label="面包屑" className="flex items-center gap-2 text-[13px] text-slate-400">
        <Link
          href="/"
          className="inline-flex items-center gap-1 font-medium text-slate-500 transition hover:text-sky-600"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-3.5 w-3.5"
          >
            <path d="m15 18-6-6 6-6" />
          </svg>
          全部工具
        </Link>
        <span>/</span>
        <span>{theme.label}</span>
        <span>/</span>
        <span className="font-medium text-slate-700">{tool.name}</span>
      </nav>

      {/* Tool Header */}
      <div className="flex flex-col gap-5 rounded-2xl border border-slate-200/80 bg-white px-7 py-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4.5">
          <span
            className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl ${theme.iconBg} ${theme.iconText}`}
          >
            <ToolIcon id={tool.id} className="h-7 w-7" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[22px] font-bold tracking-[-0.02em] text-slate-900 sm:text-[24px]">
                {tool.name}
              </h1>
              <span className="rounded-md bg-slate-100 px-2.5 py-0.5 text-[12.5px] text-slate-500">
                {tool.multiple ? `最多 ${tool.maxFiles} 个` : "单文件"} · ≤ {tool.maxSizeMB}MB
              </span>
            </div>
            <p className="mt-1.5 text-[14px] leading-[1.6] text-slate-500">{tool.desc}</p>
          </div>
        </div>

        {tool.previewFree ? (
          <div className="flex shrink-0 flex-col items-start gap-0.5 self-start rounded-xl bg-amber-50 px-4 py-2.5 ring-1 ring-inset ring-amber-200/80 sm:self-auto">
            <span className="text-[12.5px] text-amber-700">预览免费 · 解锁完整结果</span>
            <span className="text-[20px] font-bold leading-6 tabular-nums text-amber-800">
              {tool.unlockCost}
              <span className="ml-1 text-[12.5px] font-medium text-amber-700">点/次</span>
            </span>
          </div>
        ) : tool.cost === 0 ? (
          <div className="flex shrink-0 items-baseline gap-1.5 self-start rounded-xl bg-emerald-500 px-4 py-2.5 text-white sm:self-auto">
            <span className="text-[12.5px] text-emerald-50">完全</span>
            <span className="text-[20px] font-bold leading-6">免费</span>
            <span className="text-[12.5px] text-emerald-50">不扣点</span>
          </div>
        ) : (
          <div className="flex shrink-0 items-baseline gap-1.5 self-start rounded-xl bg-sky-50 px-4 py-2.5 ring-1 ring-inset ring-sky-200/80 sm:self-auto">
            <span className="text-[12.5px] text-sky-600">消耗</span>
            <span className="text-[20px] font-bold tabular-nums text-sky-700">
              {tool.cost}
            </span>
            <span className="text-[12.5px] text-sky-600">点/次</span>
          </div>
        )}
      </div>

      {/* Login / Points Hint Banner */}
      {notice && <p role="status" className="text-sm text-emerald-800">{notice}</p>}
      {user === null && (tool.cost === 0 || tool.previewFree) && (
        <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-5 py-3.5 text-[14px] text-emerald-900">
          {tool.previewFree
            ? "无需登录即可免费预览效果。满意后再兑换卡密解锁下载。"
            : "无需登录即可免费使用，每天有次数限制。"}
        </div>
      )}

      {user === null && tool.cost > 0 && !tool.previewFree && (
        <div className="space-y-3 rounded-xl border border-sky-200/80 bg-sky-50/70 px-5 py-4 text-[14px] text-sky-900">
          <p>本工具按次扣点。可直接在此兑换卡密，无需注册；也可以登录后使用账户点数。</p>
          <CardRedeemBox compact onSuccess={setNotice} />
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event("tb:focus-login"))}
            className="text-[13px] font-medium text-sky-700 hover:underline"
          >
            已有账号，去登录
          </button>
        </div>
      )}

      {insufficientPoints && user && (
        <div className="flex flex-col gap-3 rounded-xl border border-red-200/80 bg-red-50/70 px-5 py-3.5 text-[14px] text-red-700 sm:flex-row sm:items-center sm:justify-between">
          <span>
            当前剩余 <b className="tabular-nums">{user.points}</b> 点，本工具每次需消耗{" "}
            <b className="tabular-nums">{effectiveCost}</b> 点。
            {ONLINE_PURCHASE_ENABLED
              ? "可以在充值页在线购买，或兑换闲鱼购买的卡密。"
              : "请回闲鱼购买卡密，到兑换页输入卡密兑换点数。"}
          </span>
          <div className="w-full sm:max-w-md">
            <CardRedeemBox compact onSuccess={setNotice} />
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <div className={hasParams ? "grid gap-6 lg:grid-cols-12" : "space-y-6"}>
        {hasParams && (
          <div className="space-y-6 lg:col-span-5">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-7">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-[15.5px] font-semibold text-slate-900">参数设置</h2>
              <div className="flex items-center gap-3">
                {isParamsModified && (
                  <button
                    type="button"
                    onClick={resetParams}
                    className="text-[13px] text-slate-400 transition hover:text-sky-600"
                  >
                    恢复默认
                  </button>
                )}
              </div>
            </div>
            <ToolTemplates tool={tool} values={params} apply={setParams} />
            <div className="space-y-5">
              {rangeTool && !rangeFile && (
                <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-3 text-[13px] leading-[1.6] text-slate-500">
                  选择{rangeTool.kind === "audio" ? "音频" : "视频"}文件后，这里会出现
                  <b className="text-sky-600">波形 / 时间轴</b>
                  ，拖动即可选段试听，无需手动填秒数。
                </p>
              )}
              {rangeTool && rangeFile && (
                <MediaRangeEditor
                  kind={rangeTool.kind}
                  file={rangeFile}
                  value={rangeValue}
                  optional={rangeTool.optional}
                  onChange={onRangeChange}
                />
              )}
              {tool.params
                .filter((p) => visible(p) && !(rangeTool && (p.key === "start" || p.key === "end")))
                .map((p) => {
                const useSegmented =
                  p.type === "select" && p.options && p.options.length <= 3;
                return (
                  <label key={p.key} className="block text-[14px]">
                    <span className="mb-2 flex items-center justify-between font-medium text-slate-700">
                      <span>
                        {p.label}
                        {p.required && <span className="ml-0.5 text-red-500">*</span>}
                      </span>
                      {p.type === "range" && (
                        <span className="rounded-md bg-sky-50 px-2.5 py-0.5 text-[13px] font-semibold tabular-nums text-sky-700">
                          {params[p.key]}
                        </span>
                      )}
                    </span>

                    {useSegmented ? (
                      <div className="grid gap-2.5">
                        {p.options!.map((o) => {
                          const selected = (params[p.key] ?? "") === o.value;
                          return (
                            <button
                              key={o.value}
                              type="button"
                              onClick={() => setParams({ ...params, [p.key]: o.value })}
                              className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left text-[13.5px] transition ${
                                selected
                                  ? "border-sky-400 bg-sky-50 font-medium text-sky-900"
                                  : "border-slate-200 bg-slate-50/50 text-slate-600 hover:border-slate-300 hover:bg-white"
                              }`}
                            >
                              <span>{o.label}</span>
                              <span
                                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                                  selected
                                    ? "border-sky-500 bg-sky-500"
                                    : "border-slate-300 bg-white"
                                }`}
                              >
                                {selected && (
                                  <span className="h-1.5 w-1.5 rounded-full bg-white" />
                                )}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : p.type === "select" ? (
                      <select
                        value={params[p.key] ?? ""}
                        onChange={(e) =>
                          setParams({ ...params, [p.key]: e.target.value })
                        }
                        className="h-10.5 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 text-[14px] text-slate-800 outline-none transition focus:border-sky-400 focus:bg-white focus:ring-2 focus:ring-sky-500/15"
                      >
                        {p.options?.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    ) : p.type === "range" ? (
                      <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 px-4 py-3">
                        <input
                          type="range"
                          min={p.min}
                          max={p.max}
                          step={p.step}
                          value={params[p.key] ?? ""}
                          onChange={(e) =>
                            setParams({ ...params, [p.key]: e.target.value })
                          }
                          className="w-full cursor-pointer accent-sky-500"
                        />
                        <div className="mt-1.5 flex justify-between text-[12px] tabular-nums text-slate-400">
                          <span>{p.min}</span>
                          <span>{p.max}</span>
                        </div>
                      </div>
                    ) : (
                      <input
                        type={p.type === "number" ? "number" : "text"}
                        min={p.min}
                        max={p.max}
                        step={p.step}
                        value={params[p.key] ?? ""}
                        placeholder={p.placeholder}
                        onChange={(e) =>
                          setParams({ ...params, [p.key]: e.target.value })
                        }
                        className="h-10.5 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 text-[14px] text-slate-800 placeholder:text-slate-400 outline-none transition focus:border-sky-400 focus:bg-white focus:ring-2 focus:ring-sky-500/15"
                      />
                    )}
                    {p.help && (
                      <span className="mt-1.5 block text-[12.5px] text-slate-400">
                        {p.help}
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
            </div>
            {files[0] && PREVIEW_TOOLS.has(tool.id) && (
              <ToolPreview
                toolId={tool.id}
                file={files[0]}
                params={params}
                onHints={tool.id === "idphoto" ? handlePreviewHints : undefined}
              />
            )}
          </div>
        )}

        {/* Upload + Action + Result Column */}
        <div className={hasParams ? "space-y-6 lg:col-span-7" : "space-y-6"}>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-7">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-[15.5px] font-semibold text-slate-900">上传文件</h2>
              {files.length > 0 && (
                <div className="flex items-center gap-3 text-[13px]">
                  <span className="text-slate-500">
                    已选 <b className="tabular-nums text-slate-800">{files.length}</b> 个 ·{" "}
                    <b className="tabular-nums text-slate-800">{fmtSize(totalBytes)}</b>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setFiles([]);
                      clearThumbs();
                    }}
                    disabled={busy}
                    className="font-medium text-slate-400 transition hover:text-red-500 disabled:opacity-40"
                  >
                    清空
                  </button>
                </div>
              )}
            </div>

            {source && (
              <div className="mb-3 rounded-xl bg-sky-50 p-4 text-sm text-sky-900">
                {source.retry ? "已载入原文件，可调整参数后重新提交，按新任务计费" : "已引用上次结果 · 不重复上传"}
                {source.files.map(f => <p key={f.name} className="truncate">{f.name} · {fmtSize(f.size)}</p>)}
                <button className="mt-2 underline" disabled={submitting} onClick={() => setSource(null)}>移除引用</button>
              </div>
            )}
            <div
              hidden={!!source && !tool.multiple}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                pickFiles(e.dataTransfer.files);
              }}
              onClick={() => !busy && fileInputRef.current?.click()}
              className={`cursor-pointer rounded-2xl border-2 border-dashed px-6 py-11 text-center transition ${
                isDragging
                  ? "border-sky-400 bg-sky-50/70"
                  : "border-slate-200 bg-slate-50/50 hover:border-sky-300 hover:bg-sky-50/30"
              } ${busy ? "pointer-events-none opacity-60" : ""}`}
            >
              <input
                ref={fileInputRef}
                id="file-input"
                type="file"
                accept={tool.accept}
                multiple={tool.multiple}
                className="hidden"
                onChange={(e) => pickFiles(e.target.files)}
              />
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-white text-sky-500 ring-1 ring-slate-200/80">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-6 w-6"
                >
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="17 8 12 3 7 8" />
                  <line x1="12" x2="12" y1="3" y2="15" />
                </svg>
              </div>
              <p className="mt-3.5 text-[14.5px] font-medium text-slate-700">
                {isDragging
                  ? "松开即可添加文件"
                  : files.length > 0 && tool.multiple
                    ? "点击继续添加，或拖拽文件到此处"
                    : "点击选择文件，或拖拽到此处"}
              </p>
              <p className="mt-1.5 text-[13px] text-slate-400">
                {tool.multiple ? `最多 ${tool.maxFiles} 个文件 · ` : ""}
                单文件不超过 {tool.maxSizeMB}MB
                {tool.multiple ? ` · 总大小不超过 ${tool.maxTotalMB ?? tool.maxSizeMB}MB` : ""}
              </p>
            </div>

            {files.length > 0 && (
              <ul className="mt-4 max-h-64 space-y-2 overflow-auto pr-1 text-[13.5px]">
                {files.map((f, i) => {
                  const thumb = thumbFor(f);
                  return (
                  <li
                    key={`${f.name}-${f.size}-${i}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/70 bg-slate-50/70 px-3.5 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {thumb ? (
                        <img src={thumb} alt="" className="h-9 w-9 shrink-0 rounded-md object-cover ring-1 ring-slate-200" />
                      ) : null}
                      {tool.multiple && (
                        <span className="flex h-5.5 w-5.5 shrink-0 items-center justify-center rounded-md bg-slate-200/80 text-[11.5px] font-semibold tabular-nums text-slate-600">
                          {i + 1}
                        </span>
                      )}
                      <span className="truncate text-slate-700">{f.name}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <span className="mr-1.5 text-[12.5px] tabular-nums text-slate-400">
                        {fmtSize(f.size)}
                      </span>
                      {tool.multiple && files.length > 1 && (
                        <>
                          <button
                            type="button"
                            onClick={() => moveFile(i, -1)}
                            disabled={i === 0 || busy}
                            aria-label="上移"
                            className="rounded-md p-1.5 text-slate-400 hover:bg-white hover:text-slate-700 disabled:opacity-30"
                          >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-3.5 w-3.5">
                              <path d="m18 15-6-6-6 6" />
                            </svg>
                          </button>
                          <button
                            type="button"
                            onClick={() => moveFile(i, 1)}
                            disabled={i === files.length - 1 || busy}
                            aria-label="下移"
                            className="rounded-md p-1.5 text-slate-400 hover:bg-white hover:text-slate-700 disabled:opacity-30"
                          >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-3.5 w-3.5">
                              <path d="m6 9 6 6 6-6" />
                            </svg>
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => removeFile(i)}
                        disabled={busy}
                        aria-label="移除文件"
                        className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-500 disabled:opacity-30"
                      >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-3.5 w-3.5">
                          <path d="M18 6 6 18M6 6l12 12" />
                        </svg>
                      </button>
                    </div>
                  </li>
                  );
                })}
              </ul>
            )}

            {!rangeFile && previewUrl && previewKind && (
              <div className="mt-4 rounded-xl border border-slate-200/70 bg-slate-50/70 p-3">
                <p className="mb-2 text-[12px] text-slate-400">本机试听 / 预览（仅浏览器播放，不会上传）</p>
                {previewKind === "audio" ? (
                  <audio src={previewUrl} controls className="w-full" />
                ) : (
                  <video src={previewUrl} controls className="max-h-60 w-full rounded-lg bg-black" />
                )}
              </div>
            )}

            {issue && <p role="status" className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{issue}</p>}
            {progress !== null && (
              <div className="mt-4 flex items-center gap-3 text-sm">
                <progress max={100} value={progress} className="min-w-0 flex-1 accent-sky-600" />
                {progress === 100 ? "正在提交…" : `上传 ${progress}%`}
                {progress < 100 && (
                  <button
                    className="text-red-700"
                    onClick={() => {
                      chunkAbort.current?.abort();
                      upload.current?.abort();
                    }}
                  >
                    取消上传
                  </button>
                )}
              </div>
            )}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-6">
              <div className="flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={submit}
                  disabled={busy || submitting || !inputs.length || blocked || !!issue}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-sky-500 px-7 text-[14.5px] font-semibold text-white transition hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {busy || submitting ? (
                    <>
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                      处理中…
                    </>
                  ) : (
                    <>
                      {blocked ? "请先登录或兑换点数" : tool.previewFree
                        ? "免费生成预览"
                        : tool.cost === 0
                          ? "开始处理（免费）"
                          : `开始处理（扣 ${effectiveCost} 点）`}
                    </>
                  )}
                </button>
                <span className="text-[13px] text-slate-400">
                  失败自动退点
                  {user && tool.cost > 0 && !tool.previewFree && taskBonus > 0 && (
                    <> · 首次扣点任务成功再送 <b className="text-emerald-600">{taskBonus}</b> 点</>
                  )}
                  {quote.additions.length > 0 && (
                    <> · 报价 {quote.base} 点 + {quote.additions.map((item) => `${item.label} ${item.points} 点`).join(" + ")}</>
                  )}
                </span>
              </div>

              {err && (
                <p role="alert" className="text-[13px] font-medium text-red-600">
                  {err}
                </p>
              )}
            </div>
          </div>

          {/* Job Status & Results */}
          {job && (
            <div className="rounded-2xl border border-slate-200/80 bg-white p-7">
              {busy && (
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between text-[14.5px]">
                    <div className="flex items-center gap-2.5 font-medium text-slate-800">
                      <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-sky-500" />
                      {job.status === "queued" ? "排队中…" : "正在处理文件…"}
                      <Link href="/tasks" className="text-sky-700 underline">到任务中心查看</Link>
                    </div>
                    <span className="text-[13px] tabular-nums text-slate-500">
                      已用时 {elapsed}s
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div className="animate-progress-indeterminate h-full w-1/3 rounded-full bg-sky-500" />
                  </div>
                </div>
              )}

              {job.status === "done" && (
                <div>
                  {job.expired || job.outputs.length === 0 ? (
                    <p className="text-[14px] text-slate-500">
                      结果文件已删除或过期，请重新提交。
                    </p>
                  ) : (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-[15.5px] font-semibold text-slate-900">处理完成</p>
                          <p className="mt-0.5 text-[13px] text-slate-400">
                            耗时 {elapsed} 秒 · 文件 24 小时内可重复下载
                          </p>
                          {job.bonus ? (
                            <p className="mt-1 text-[12.5px] font-medium text-emerald-600">
                              首次任务奖励 +{job.bonus} 点已自动入账（右上角菜单「点数明细」可查全部流水）
                            </p>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          onClick={resetAll}
                          className="h-9 rounded-lg border border-slate-200 px-3.5 text-[13px] font-medium text-slate-600 transition hover:bg-slate-50"
                        >
                          再处理一次
                        </button>
                      </div>

                      {submittedBytes > 0 && ["pdf-compress", "video-compress"].includes(tool.id) && (
                        <p className="text-sm text-emerald-800">{fmtSize(submittedBytes)} → {fmtSize(job.outputs[0].size)} · 减少 {(100 - job.outputs[0].size * 100 / submittedBytes).toFixed(1)}%</p>
                      )}
                      {tool.id === "idphoto" && job.outputs.some(o => o.name === "规格检查.txt") && (
                        <OcrTextBlock jobId={job.id} unlocked={false} previewFile="规格检查.txt" fullFile="规格检查.txt" />
                      )}
                      {tool.previewFree && !TEXT_PREVIEW[tool.id] && (
                        <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5">
                          <p className="mb-2.5 text-[12.5px] text-slate-400">
                            效果预览（页面直接查看、无水印；下方免费下载为带水印版，高清原件解锁后下载）
                          </p>
                          <div className={`grid gap-3 ${files[0] && showThumbs ? "sm:grid-cols-2" : ""}`}>
                            {files[0] && showThumbs && thumbFor(files[0]) && (
                              <div>
                                <p className="mb-1.5 text-[12px] text-slate-500">原图</p>
                                <img
                                  src={thumbFor(files[0])!}
                                  alt="原图"
                                  className="mx-auto max-h-80 w-auto max-w-full rounded-lg bg-white object-contain ring-1 ring-slate-100"
                                />
                              </div>
                            )}
                            <div>
                              {files[0] && showThumbs && <p className="mb-1.5 text-[12px] text-slate-500">处理结果</p>}
                              <img
                                src={`/api/jobs/${job.id}/preview`}
                                alt="处理结果预览"
                                draggable={false}
                                onContextMenu={(e) => e.preventDefault()}
                                onError={(e) => {
                                  e.currentTarget.style.display = "none";
                                }}
                                className="mx-auto max-h-80 w-auto max-w-full rounded-lg bg-white object-contain ring-1 ring-slate-100"
                              />
                            </div>
                          </div>
                        </div>
                      )}

                      {!tool.previewFree && files[0] && showThumbs && thumbFor(files[0]) && resultImage && (
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <p className="mb-1.5 text-[12px] text-slate-500">原图</p>
                            <img src={thumbFor(files[0])!} alt="原图" className="mx-auto max-h-72 w-auto max-w-full rounded-lg object-contain ring-1 ring-slate-100" />
                          </div>
                          <div>
                            <p className="mb-1.5 text-[12px] text-slate-500">处理结果</p>
                            <img
                              src={`/api/files/${job.id}/${encodeURIComponent(resultImage.name)}?view=1`}
                              alt="处理结果"
                              className="mx-auto max-h-72 w-auto max-w-full rounded-lg object-contain ring-1 ring-slate-100"
                            />
                          </div>
                        </div>
                      )}

                      {TEXT_PREVIEW[tool.id] && (
                        <OcrTextBlock
                          jobId={job.id}
                          unlocked={!!job.unlocked}
                          previewFile={TEXT_PREVIEW[tool.id]!.previewFile}
                          fullFile={TEXT_PREVIEW[tool.id]!.fullFile}
                        />
                      )}

                      <ul className="space-y-2.5">
                        {job.outputs.map((o) => (
                          <li key={o.name}>
                            <a
                              href={`/api/files/${job.id}/${encodeURIComponent(o.name)}`}
                              className="group flex items-center justify-between gap-4 rounded-xl border border-sky-200/80 bg-sky-50/40 px-4.5 py-3.5 text-[14px] transition hover:border-sky-400 hover:bg-sky-50"
                            >
                              <div className="min-w-0">
                                <p className="truncate font-medium text-slate-800 group-hover:text-sky-700">
                                  {o.name}
                                </p>
                                <p className="mt-0.5 text-[12.5px] tabular-nums text-slate-400">
                                  {fmtSize(o.size)}
                                </p>
                              </div>
                              <span className="inline-flex h-8.5 shrink-0 items-center rounded-lg bg-sky-500 px-4 text-[13px] font-medium text-white transition group-hover:bg-sky-600">
                                下载
                              </span>
                            </a>
                            <SaveHint id={job.id} name={o.name} />
                          </li>
                        ))}
                      </ul>

                      {tool.previewFree && (job.lockedOutputs?.length ?? 0) > 0 && (
                        <div
                          className={`rounded-xl border p-4 ${
                            job.unlocked
                              ? "border-emerald-200/80 bg-emerald-50/40"
                              : "border-amber-200/80 bg-amber-50/40"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p
                                className={`text-[14px] font-semibold ${
                                  job.unlocked ? "text-emerald-800" : "text-amber-900"
                                }`}
                              >
                                {job.unlocked ? "可下载文件（已解锁）" : "解锁后可下载"}
                              </p>
                              <p
                                className={`mt-0.5 text-[12.5px] ${
                                  job.unlocked ? "text-emerald-700/80" : "text-amber-800/80"
                                }`}
                              >
                                {job.unlocked
                                  ? "以下文件可直接下载，24 小时内有效"
                                  : `预览免费。当前余额 ${user?.points ?? 0} 点，解锁需 ${job.unlockCost ?? tool.unlockCost} 点`}
                              </p>
                            </div>
                            {!job.unlocked && (
                              <button
                                type="button"
                                onClick={() => unlock(job.id)}
                                disabled={unlocking || !user || user.points < (job.unlockCost ?? tool.unlockCost ?? 0)}
                                className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg bg-amber-500 px-4 text-[13px] font-medium text-white transition hover:bg-amber-600 disabled:opacity-50"
                              >
                                {unlocking ? (
                                  <>
                                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                                    解锁中…
                                  </>
                                ) : (
                                  <>{unlockActionLabel(tool)}</>
                                )}
                              </button>
                            )}
                          </div>
                          <ul className="mt-3 space-y-2">
                            {(job.lockedOutputs ?? []).map((o) =>
                              job.unlocked ? (
                                <li key={o.name}>
                                  <a
                                    href={`/api/files/${job.id}/${encodeURIComponent(o.name)}`}
                                    className="group flex items-center justify-between gap-4 rounded-lg border border-emerald-200/80 bg-white px-4 py-3 text-[13.5px] transition hover:border-emerald-400"
                                  >
                                    <div className="min-w-0">
                                      <p className="truncate font-medium text-slate-800">{o.name}</p>
                                      <p className="mt-0.5 text-[12.5px] tabular-nums text-slate-400">
                                        {fmtSize(o.size)}
                                      </p>
                                    </div>
                                    <span className="inline-flex h-8 shrink-0 items-center rounded-lg bg-emerald-600 px-3.5 text-[12.5px] font-medium text-white transition group-hover:bg-emerald-700">
                                      下载
                                    </span>
                                  </a>
                                  <SaveHint id={job.id} name={o.name} />
                                </li>
                              ) : (
                                <li
                                  key={o.name}
                                  className="flex items-center justify-between gap-4 rounded-lg border border-dashed border-amber-200 bg-white/60 px-4 py-3 text-[13.5px]"
                                >
                                  <p className="truncate text-slate-500">
                                    {o.name}（{fmtSize(o.size)}）
                                  </p>
                                  <span className="shrink-0 text-[12px] text-amber-800">解锁后可下载</span>
                                </li>
                              )
                            )}
                          </ul>
                        </div>
                      )}

                      {mattingPng && (
                        <MattingEditor
                          key={`${job.id}:${mattingPng.name}`}
                          jobId={job.id}
                          cutoutName={mattingPng.name}
                        />
                      )}
                      {tool.id === "image-matting" && job.unlocked && !mattingPng && (
                        <p className="rounded-xl bg-slate-50 p-3 text-[12.5px] text-slate-500">
                          当前是白底 JPG；局部擦除/恢复仅支持透明底 PNG。需要手工修边时，请选择透明底重新生成，修复后再转换格式。
                        </p>
                      )}

                      <ContinueResult key={job.id} job={job} tool={tool.id} />

                      {tool.previewFree && !job.unlocked && (user?.points ?? 0) < (job.unlockCost ?? tool.unlockCost ?? 0) && (
                        <div className="rounded-xl border border-sky-200/80 bg-sky-50/60 p-4">
                          <p className="mb-2 text-[13px] text-sky-900">点数不足，可在此兑换卡密后解锁。</p>
                          <CardRedeemBox compact onSuccess={setNotice} />
                          {user?.isTrial && <button type="button" className="mt-3 text-sm text-sky-800 underline"
                            onClick={() => window.dispatchEvent(new Event("tb:focus-login"))}>登录已有账号并带入预览</button>}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {(job.status === "failed" || (job.status === "done" && !job.expired)) && deleteButton(job.id)}
              {job.status === "failed" && (
                <div className="rounded-xl border border-red-200/80 bg-red-50/70 p-4 text-[14px] text-red-700">
                  <p className="font-semibold">处理失败</p>
                  <p className="mt-1 text-[13px] text-red-600">
                    {job.error || "未知错误"}
                    {tool.cost > 0 && !tool.previewFree
                      ? "。本次消耗的点数已自动退回。"
                      : "。本次未扣点数。"}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-3 text-[13px]">
                    <Link
                      href={`/feedback?type=bug&tool=${tool.id}`}
                      className="inline-flex h-8.5 items-center rounded-lg bg-red-500 px-4 font-medium text-white transition hover:bg-red-600"
                    >
                      反馈问题 · 核实后补偿点数
                    </Link>
                    <button
                      type="button"
                      onClick={resetAll}
                      className="rounded-lg px-2 py-1.5 font-medium text-red-600/80 underline-offset-2 transition hover:underline"
                    >
                      重新处理
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Recent Jobs: results stay downloadable for 24h even after a page refresh */}
      {history && history.some((h) => h.id !== job?.id) && (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[15.5px] font-semibold text-slate-900">最近任务</h2>
            <p className="text-[12.5px] text-slate-400">结果文件保留 24 小时，刷新页面后也可在此重新下载</p>
          </div>
          <ul className="space-y-3">
            {history
              .filter((h) => h.id !== job?.id)
              .map((h) => (
                <li key={h.id} className="rounded-xl border border-slate-100 bg-slate-50/60 p-4">
                  <p className="mb-2.5 flex items-center gap-2 text-[13px] font-medium text-slate-700">
                    {h.status === "done" ? (
                      <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                    ) : h.status === "failed" ? (
                      <span className="h-2 w-2 shrink-0 rounded-full bg-red-500" />
                    ) : (
                      <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-sky-500" />
                    )}
                    {h.status === "done"
                      ? "处理完成"
                      : h.status === "failed"
                        ? "处理失败"
                        : h.status === "queued"
                          ? "排队中…"
                          : "处理中…"}
                    <span className="font-normal tabular-nums text-slate-400">
                      {new Date(h.finishedAt ?? h.createdAt).toLocaleString("zh-CN", {
                        month: "2-digit",
                        day: "2-digit",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </p>
                  {h.status === "done" && !h.expired && h.previewFree && !TEXT_PREVIEW[tool.id] && (
                    <img
                      src={`/api/jobs/${h.id}/preview`}
                      alt=""
                      draggable={false}
                      onContextMenu={(e) => e.preventDefault()}
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                      }}
                      className="mb-2.5 max-h-48 w-auto max-w-full rounded-lg bg-white object-contain ring-1 ring-slate-100"
                    />
                  )}
                  {h.status === "done" &&
                    (h.expired || h.outputs.length === 0 ? (
                      <p className="text-[13px] text-slate-500">结果文件已删除或过期</p>
                    ) : (
                      <ul className="space-y-2">
                        {h.outputs.map((o) => (
                          <li key={o.name}>
                            <a
                              href={`/api/files/${h.id}/${encodeURIComponent(o.name)}`}
                              className="group flex items-center justify-between gap-4 rounded-xl border border-sky-200/80 bg-white px-4 py-3 text-[14px] transition hover:border-sky-400 hover:bg-sky-50"
                            >
                              <div className="min-w-0">
                                <p className="truncate font-medium text-slate-800 group-hover:text-sky-700">{o.name}</p>
                                <p className="mt-0.5 text-[12.5px] tabular-nums text-slate-400">{fmtSize(o.size)}</p>
                              </div>
                              <span className="inline-flex h-8 shrink-0 items-center rounded-lg bg-sky-500 px-3.5 text-[13px] font-medium text-white transition group-hover:bg-sky-600">
                                下载
                              </span>
                            </a>
                            <SaveHint id={h.id} name={o.name} />
                          </li>
                        ))}
                      </ul>
                    ))}
                  {h.status === "done" && h.previewFree && (h.lockedOutputs?.length ?? 0) > 0 && (
                    <div className="mt-2.5">
                      {h.unlocked ? (
                        <ul className="space-y-2">
                          {(h.lockedOutputs ?? []).map((o) => (
                            <li key={o.name}>
                              <a
                                href={`/api/files/${h.id}/${encodeURIComponent(o.name)}`}
                                className="group flex items-center justify-between gap-4 rounded-lg border border-emerald-200/80 bg-white px-3.5 py-2.5 text-[13.5px] transition hover:border-emerald-400"
                              >
                                <div className="min-w-0">
                                  <p className="truncate font-medium text-slate-800">{o.name}</p>
                                  <p className="mt-0.5 text-[12.5px] tabular-nums text-slate-400">{fmtSize(o.size)}</p>
                                </div>
                                <span className="inline-flex h-8 shrink-0 items-center rounded-lg bg-emerald-600 px-3.5 text-[12.5px] font-medium text-white transition group-hover:bg-emerald-700">
                                  下载
                                </span>
                              </a>
                              <SaveHint id={h.id} name={o.name} />
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <button
                          type="button"
                          onClick={() => unlock(h.id)}
                          disabled={unlocking}
                          className="inline-flex h-8 items-center rounded-lg border border-amber-300 bg-amber-50 px-3 text-[12.5px] font-medium text-amber-800 transition hover:bg-amber-100 disabled:opacity-50"
                        >
                          {unlocking ? "解锁中…" : unlockActionLabel(tool)}
                        </button>
                      )}
                    </div>
                  )}
                  {h.status === "failed" && (
                    <p className="text-[13px] text-red-600">{h.error || "未知错误"}</p>
                  )}
                  {h.hasFiles && (h.status === "failed" || h.status === "done") && deleteButton(h.id)}
                </li>
              ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** 文本型结果内嵌展示（OCR/字幕）：免费看截断版，解锁后拉取全文直接展示 */
function OcrTextBlock({
  jobId,
  unlocked,
  previewFile,
  fullFile,
}: {
  jobId: string;
  unlocked: boolean;
  previewFile: string;
  fullFile: string;
}) {
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const name = unlocked ? fullFile : previewFile;
    fetch(`/api/files/${jobId}/${encodeURIComponent(name)}`)
      .then((r) => (r.ok ? r.text() : ""))
      .then((t) => {
        if (alive) setText(t);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [jobId, unlocked]);

  if (!text) return null;
  return (
    <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 text-[13px] leading-relaxed text-slate-700">
      {text}
    </pre>
  );
}
