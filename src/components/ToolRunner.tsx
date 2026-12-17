"use client";

import { useEffect, useRef, useState } from "react";
import type { ParamDef, ToolDef } from "@/lib/pricing";

type JobState = {
  id: string;
  status: "queued" | "processing" | "done" | "failed";
  error?: string;
  outputs: { name: string; size: number }[];
  expired?: boolean;
};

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
  const [files, setFiles] = useState<File[]>([]);
  const [job, setJob] = useState<JobState | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => {
    if (pollRef.current) clearInterval(pollRef.current);
    if (tickRef.current) clearInterval(tickRef.current);
  }, []);

  const visible = (p: ParamDef) => !p.showIf || params[p.showIf.key] === p.showIf.equals;

  function pickFiles(list: FileList | null) {
    if (!list) return;
    const arr = Array.from(list).slice(0, tool.maxFiles);
    setFiles(arr);
    setErr("");
  }

  async function submit() {
    if (submitting || files.length === 0) return;
    setSubmitting(true);
    setErr("");
    setJob(null);
    try {
      for (const p of tool.params) {
        if (visible(p) && p.required && !String(params[p.key] ?? "").trim()) {
          throw new Error(`请填写「${p.label}」`);
        }
      }
      const fd = new FormData();
      fd.set("tool", tool.id);
      fd.set("params", JSON.stringify(params));
      for (const f of files) fd.append("files", f);
      const r = await fetch("/api/jobs", { method: "POST", body: fd });
      const d = (await r.json()) as { jobId?: string; error?: string };
      if (!r.ok || !d.jobId) throw new Error(d.error || "提交失败");
      startPolling(d.jobId);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "提交失败");
      setSubmitting(false);
    }
  }

  function startPolling(jobId: string) {
    setJob({ id: jobId, status: "queued", outputs: [] });
    setElapsed(0);
    if (tickRef.current) clearInterval(tickRef.current);
    tickRef.current = setInterval(() => setElapsed((s) => s + 1), 1000);
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      const r = await fetch(`/api/jobs/${jobId}`);
      if (!r.ok) return;
      const d = (await r.json()) as JobState;
      setJob(d);
      if (d.status === "done" || d.status === "failed") {
        if (pollRef.current) clearInterval(pollRef.current);
        if (tickRef.current) clearInterval(tickRef.current);
        setSubmitting(false);
        window.dispatchEvent(new Event("tb:refresh"));
      }
    }, 1500);
  }

  const busy = job !== null && (job.status === "queued" || job.status === "processing");

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-white p-6 shadow-sm">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <span className="text-4xl">{tool.emoji}</span>
            <div>
              <h1 className="text-xl font-bold">{tool.name}</h1>
              <p className="text-sm text-gray-500">{tool.desc}</p>
            </div>
          </div>
          <span className="rounded-full bg-amber-50 px-3 py-1 text-sm font-medium text-amber-600">
            {tool.cost} 点/次
          </span>
        </div>
      </div>

      <div className="rounded-2xl bg-white p-6 shadow-sm">
        {tool.params.length > 0 && (
          <div className="mb-6 grid gap-4 sm:grid-cols-2">
            {tool.params.filter(visible).map((p) => (
              <label key={p.key} className="block text-sm">
                <span className="mb-1 block font-medium">
                  {p.label}
                  {p.required && <span className="text-red-500"> *</span>}
                </span>
                {p.type === "select" ? (
                  <select
                    value={params[p.key] ?? ""}
                    onChange={(e) => setParams({ ...params, [p.key]: e.target.value })}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-amber-500"
                  >
                    {p.options?.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                ) : p.type === "range" ? (
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min={p.min}
                      max={p.max}
                      step={p.step}
                      value={params[p.key] ?? ""}
                      onChange={(e) => setParams({ ...params, [p.key]: e.target.value })}
                      className="flex-1 accent-amber-500"
                    />
                    <span className="w-10 text-right tabular-nums">{params[p.key]}</span>
                  </div>
                ) : (
                  <input
                    type={p.type === "number" ? "number" : "text"}
                    min={p.min}
                    max={p.max}
                    step={p.step}
                    value={params[p.key] ?? ""}
                    placeholder={p.placeholder}
                    onChange={(e) => setParams({ ...params, [p.key]: e.target.value })}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-amber-500"
                  />
                )}
                {p.help && <span className="mt-1 block text-xs text-gray-400">{p.help}</span>}
              </label>
            ))}
          </div>
        )}

        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            pickFiles(e.dataTransfer.files);
          }}
          className="rounded-xl border-2 border-dashed border-gray-300 p-8 text-center"
        >
          <input
            id="file-input"
            type="file"
            accept={tool.accept}
            multiple={tool.multiple}
            className="hidden"
            onChange={(e) => pickFiles(e.target.files)}
          />
          <label htmlFor="file-input" className="cursor-pointer text-sm text-gray-500">
            点击选择文件，或拖拽到此处
            <span className="mt-1 block text-xs text-gray-400">
              {tool.multiple ? `最多 ${tool.maxFiles} 个文件 · ` : ""}单文件 ≤ {tool.maxSizeMB}MB
            </span>
          </label>
        </div>

        {files.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm">
            {files.map((f, i) => (
              <li key={i} className="flex justify-between rounded bg-gray-50 px-3 py-1.5">
                <span className="truncate">{f.name}</span>
                <span className="text-gray-400">{fmtSize(f.size)}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-5 flex items-center gap-4">
          <button
            onClick={submit}
            disabled={busy || submitting || files.length === 0}
            className="rounded-lg bg-amber-500 px-6 py-2.5 font-medium text-white hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busy ? "处理中…" : `开始处理（扣 ${tool.cost} 点）`}
          </button>
          {err && <span className="text-sm text-red-500">{err}</span>}
        </div>
      </div>

      {job && (
        <div className="rounded-2xl bg-white p-6 shadow-sm">
          {busy && (
            <div className="flex items-center gap-3 text-sm text-gray-600">
              <span className="h-2 w-2 animate-pulse rounded-full bg-amber-500" />
              正在处理，已用时 {elapsed} 秒，请勿关闭页面…
            </div>
          )}
          {job.status === "done" && (
            <div>
              {job.expired || job.outputs.length === 0 ? (
                <p className="text-sm text-gray-500">结果文件已过期（超过 24 小时），请重新提交。</p>
              ) : (
                <>
                  <p className="mb-3 text-sm text-green-600">处理完成！文件 24 小时内可重复下载：</p>
                  <ul className="space-y-2">
                    {job.outputs.map((o) => (
                      <li key={o.name}>
                        <a
                          href={`/api/files/${job.id}/${encodeURIComponent(o.name)}`}
                          className="flex items-center justify-between rounded-lg border border-gray-200 px-4 py-2 text-sm hover:border-amber-400 hover:bg-amber-50"
                        >
                          <span className="truncate">{o.name}</span>
                          <span className="ml-4 shrink-0 text-gray-400">{fmtSize(o.size)}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
          {job.status === "failed" && (
            <p className="text-sm text-red-500">
              处理失败：{job.error || "未知错误"}。本次消耗的 {tool.cost} 点已自动退回。
            </p>
          )}
        </div>
      )}
    </div>
  );
}
