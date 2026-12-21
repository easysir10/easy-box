"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { getTool, TOOLS, unlockActionLabel } from "@/lib/pricing";
import ContinueResult from "./ContinueResult";
import CardRedeemBox from "./CardRedeemBox";

type JobRow = {
  cost: number;
  filename?: string;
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
  const [filter, setFilter] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState("");
  const [balance, setBalance] = useState(0);
  const [now, setNow] = useState(Date.now);
  const sequence = useRef(0);

  const load = useCallback(async () => {
    const current = ++sequence.current;
    try {
      const [me, r] = await Promise.all([fetch("/api/auth/me"),
        fetch(`/api/jobs?limit=10&offset=${page * 10}&tool=${filter}&status=${status}`)]);
      if (!me.ok || !r.ok) throw new Error();
      const { user } = await me.json();
      const d = await r.json();
      if (current !== sequence.current) return;
      setNeedLogin(!user);
      setBalance(user?.points ?? 0);
      setMore(!!d.more);
      setJobs(d.jobs ?? []);
      setError("");
      setNow(Date.now());
    } catch {
      if (current !== sequence.current) return;
      setJobs([]);
      setError("任务加载失败，请重试");
    }
  }, [page, filter, status]);

  const active = jobs?.some(j => j.status === "processing" || j.status === "queued");
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, active ? 4000 : 60000);
    return () => clearInterval(timer);
  }, [active, load]);

  async function act(job: JobRow, unlock: boolean) {
    if (pending) return;
    if (!confirm(unlock ? `确定使用 ${getTool(job.tool)?.unlockCost} 点解锁本次结果？` : "永久删除原件和所有结果？不可恢复，不退点。")) return;
    setPending(job.id);
    try {
      const res = await fetch(`/api/jobs/${job.id}${unlock ? "/unlock" : ""}`, { method: unlock ? "POST" : "DELETE" });
      if (!res.ok) throw new Error((await res.json()).error);
      window.dispatchEvent(new Event("tb:refresh"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失败，请刷新重试");
    } finally {
      setPending("");
    }
  }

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
        <p className="mt-1 text-[14px] text-slate-500">文件从任务结束起保留 24 小时。处理中的任务会自动刷新。</p>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <select aria-label="工具" className="h-11 rounded-lg border border-slate-200 bg-white px-3" value={filter}
          onChange={e => { setFilter(e.target.value); setPage(0); }}>
          <option value="">全部工具</option>
          {TOOLS.filter(t => t.enabled).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <select aria-label="任务状态" className="h-11 rounded-lg border border-slate-200 bg-white px-3" value={status}
          onChange={e => { setStatus(e.target.value); setPage(0); }}>
          <option value="">全部状态</option><option value="active">处理中</option>
          <option value="done">成功</option><option value="failed">失败</option>
        </select>
        <button className="h-11 px-3 text-sky-700 hover:underline" onClick={() => void load()}>刷新</button>
      </div>
      {error && <p role="alert" className="text-red-700">{error}</p>}

      {needLogin ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <p className="text-[14px] text-slate-600">登录、兑换卡密，或先试用免费工具后，即可在此查看任务。</p>
          <Link href="/" className="mt-4 inline-flex h-10 items-center rounded-xl bg-sky-500 px-5 text-[13.5px] font-semibold text-white">
            去选择工具
          </Link>
        </div>
      ) : jobs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center text-[14px] text-slate-500">
          {filter || status || page ? "没有符合条件的任务。" : "还没有任务。选一个工具上传文件即可开始。"}
        </div>
      ) : (
        <ul className="space-y-3">
          {jobs.map((job) => {
            const tool = getTool(job.tool);
            const files = [
              ...job.outputs,
              ...(job.unlocked ? job.lockedOutputs ?? [] : []),
            ];
            const minutes = Math.ceil(((job.finishedAt ?? job.createdAt) + 86400000 - now) / 60000);
            const expired = job.expired || minutes <= 0;
            return (
              <li key={job.id} className="rounded-2xl border border-slate-200/80 bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <Link href={`/tools/${job.tool}`} className="text-[15px] font-semibold text-slate-900 hover:text-sky-700">
                      {tool?.name ?? job.tool}
                    </Link>
                    {job.filename && <p className="truncate text-sm text-slate-600">{job.filename}</p>}
                    <p className="mt-0.5 text-[13px] text-slate-600">
                      {job.status === "done" ? "处理完成" : job.status === "failed" ? "处理失败" : job.status === "queued" ? "排队中" : "处理中"}
                      {" · "}
                      {new Date(job.finishedAt ?? job.createdAt).toLocaleString("zh-CN", { hour12: false })}
                      {job.cost > 0 && ` · 提交 ${job.cost} 点`}
                      {job.hasFiles && job.finishedAt && !expired && ` · 剩余 ${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分`}
                    </p>
                  </div>
                  {job.hasFiles && (job.status === "done" || job.status === "failed") && (
                    <button
                      type="button"
                      className="min-h-10 text-[13px] text-red-700 hover:underline"
                      disabled={!!pending}
                      onClick={() => void act(job, false)}
                    >
                      删除服务器文件
                    </button>
                  )}
                </div>
                {job.status === "failed" && <p className="mt-2 text-[13px] text-red-600">{job.error || "处理失败"}</p>}
                {job.status === "failed" && job.hasFiles && !expired &&
                  <Link className="mt-3 inline-block text-sm text-sky-700 underline" href={`/tools/${job.tool}?fromJob=${job.id}&retry=1`}>调整参数重试</Link>}
                {job.status === "done" && (expired || files.length === 0) && (
                  <p className="mt-2 text-[13px] text-slate-500">结果文件已删除或过期</p>
                )}
                {job.status === "done" && !expired && job.previewFree && !job.unlocked && tool && (
                  <div className="mt-3 space-y-3 rounded-xl bg-amber-50 p-4 text-sm">
                    {["image-matting", "idphoto"].includes(job.tool) &&
                      <img src={`/api/jobs/${job.id}/preview`} alt="任务效果预览" className="max-h-48 max-w-full rounded-lg" />}
                    <p>余额 {balance} 点 · {unlockActionLabel(tool)}</p>
                    {balance < (tool.unlockCost ?? 0) ? <CardRedeemBox compact /> :
                      <button disabled={!!pending} className="rounded-lg bg-sky-700 px-4 py-2 text-white disabled:opacity-50"
                        onClick={() => void act(job, true)}>解锁完整结果</button>}
                  </div>
                )}
                {job.status === "done" && !expired && files.length > 0 && (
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
                {!expired && job.status === "done" && <ContinueResult job={job} tool={job.tool} />}
              </li>
            );
          })}
        </ul>
      )}
      {(more || page > 0) && <nav className="flex items-center justify-center gap-5 text-sm">
        <button className="p-3 text-sky-800 disabled:opacity-40" disabled={!page} onClick={() => setPage(page - 1)}>上一页</button>
        第 {page + 1} 页
        <button className="p-3 text-sky-800 disabled:opacity-40" disabled={!more} onClick={() => setPage(page + 1)}>下一页</button>
      </nav>}
    </div>
  );
}
