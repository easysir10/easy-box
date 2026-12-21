"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { getTool, nextToolsForFile } from "@/lib/pricing";

type JobRow = {
  id: string;
  tool: string;
  status: "queued" | "processing" | "done" | "failed";
  error?: string;
  outputs: { name: string; size: number }[];
  createdAt: number;
  finishedAt?: number;
  expired?: boolean;
  hasFiles?: boolean;
  previewFree?: boolean;
  unlocked?: boolean;
  lockedOutputs?: { name: string; size: number }[];
};

function fmtSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export default function TaskCenter() {
  const [jobs, setJobs] = useState<JobRow[] | null>(null);
  const [needLogin, setNeedLogin] = useState(false);

  const load = useCallback(async () => {
    const me = await fetch("/api/auth/me");
    const user = ((await me.json()) as { user: unknown }).user;
    if (!user) {
      setNeedLogin(true);
      setJobs([]);
      return;
    }
    setNeedLogin(false);
    const r = await fetch("/api/jobs?limit=20");
    const d = (await r.json()) as { jobs?: JobRow[] };
    setJobs(d.jobs ?? []);
  }, []);

  useEffect(() => {
    void load();
    const h = () => void load();
    window.addEventListener("tb:refresh", h);
    return () => window.removeEventListener("tb:refresh", h);
  }, [load]);

  if (jobs === null) return <div className="h-48 animate-pulse rounded-2xl bg-slate-100" />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[24px] font-bold tracking-[-0.02em] text-slate-900">任务中心</h1>
        <p className="mt-1 text-[14px] text-slate-500">最近处理记录会保留 24 小时，可在此下载结果或删除服务器文件。</p>
      </div>

      {needLogin ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <p className="text-[14px] text-slate-600">登录、兑换卡密，或先试用免费工具后，即可在此查看任务。</p>
          <Link href="/" className="mt-4 inline-flex h-10 items-center rounded-xl bg-sky-500 px-5 text-[13.5px] font-semibold text-white">
            去选择工具
          </Link>
        </div>
      ) : jobs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center text-[14px] text-slate-500">
          还没有任务。选一个工具上传文件即可开始。
        </div>
      ) : (
        <ul className="space-y-3">
          {jobs.map((job) => {
            const tool = getTool(job.tool);
            const files = [
              ...job.outputs,
              ...(job.unlocked ? job.lockedOutputs ?? [] : []),
            ];
            const nextFile = files.find((f) => !/\.zip$/i.test(f.name));
            const next = nextFile ? nextToolsForFile(nextFile.name, job.tool) : [];
            return (
              <li key={job.id} className="rounded-2xl border border-slate-200/80 bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Link href={`/tools/${job.tool}`} className="text-[15px] font-semibold text-slate-900 hover:text-sky-700">
                      {tool?.name ?? job.tool}
                    </Link>
                    <p className="mt-0.5 text-[12.5px] text-slate-400">
                      {job.status === "done" ? "处理完成" : job.status === "failed" ? "处理失败" : job.status === "queued" ? "排队中" : "处理中"}
                      {" · "}
                      {new Date(job.finishedAt ?? job.createdAt).toLocaleString("zh-CN", { hour12: false })}
                    </p>
                  </div>
                  {job.hasFiles && (job.status === "done" || job.status === "failed") && (
                    <button
                      type="button"
                      className="min-h-10 text-[13px] text-red-700 hover:underline"
                      onClick={async () => {
                        if (!window.confirm("永久删除本次任务的服务器文件？删除后不可恢复。")) return;
                        await fetch(`/api/jobs/${job.id}`, { method: "DELETE" });
                        void load();
                      }}
                    >
                      删除服务器文件
                    </button>
                  )}
                </div>
                {job.status === "failed" && <p className="mt-2 text-[13px] text-red-600">{job.error || "处理失败"}</p>}
                {job.status === "done" && (job.expired || files.length === 0) && (
                  <p className="mt-2 text-[13px] text-slate-500">结果文件已删除或过期</p>
                )}
                {job.status === "done" && files.length > 0 && (
                  <ul className="mt-3 space-y-2">
                    {files.map((o) => (
                      <li key={o.name}>
                        <a
                          href={`/api/files/${job.id}/${encodeURIComponent(o.name)}`}
                          className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-2.5 text-[13.5px] hover:border-sky-300"
                        >
                          <span className="truncate">{o.name}</span>
                          <span className="ml-3 shrink-0 text-slate-400">{fmtSize(o.size)} · 下载</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
                {nextFile && next.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {next.map((t) => (
                      <Link
                        key={t.id}
                        href={`/tools/${t.id}?fromJob=${job.id}&file=${encodeURIComponent(nextFile.name)}`}
                        className="rounded-lg bg-slate-100 px-3 py-1.5 text-[12.5px] font-medium text-slate-700 hover:bg-sky-50 hover:text-sky-700"
                      >
                        继续用{t.name}
                      </Link>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
