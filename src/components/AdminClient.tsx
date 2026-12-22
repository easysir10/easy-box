"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import PasswordInput from "./PasswordInput";

type Me = { id: number; username: string; role: "user" | "admin" };
type Stats = {
  users: number;
  trials: number;
  guests: number;
  jobsTotal: number;
  jobsDone: number;
  jobsFailed: number;
  jobsProcessing: number;
  feedbacksOpen: number;
  last24h: { users: number; total: number; done: number; failed: number };
  queue: { lightQueued: number; heavyQueued: number; processing: number };
  byTool: Record<string, { total: number; done: number; failed: number; avgMs: number }>;
};
type JobRow = {
  id: string;
  tool: string;
  status: string;
  files: number;
  createdAt: number;
  error?: string;
};
type UserRow = {
  id: number;
  username: string;
  points: number;
  status: string;
  channel?: string;
  createdAt: number;
};
type FeedbackRow = {
  id: number;
  username: string;
  type: "bug" | "suggestion";
  tool?: string;
  content: string;
  contact?: string;
  status: "open" | "processing" | "resolved" | "closed";
  reply?: string;
  createdAt: number;
};

const STATUS_LABELS: Record<string, string> = {
  queued: "排队中",
  processing: "处理中",
  done: "已完成",
  failed: "失败",
  active: "正常",
  disabled: "已停用",
  open: "待处理",
  resolved: "已解决",
  closed: "已关闭",
};

function fmtTime(timestamp: number) {
  return new Date(timestamp).toLocaleString("zh-CN", { hour12: false });
}

function fmtDuration(ms: number) {
  if (!ms) return "—";
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)} 秒` : `${ms} 毫秒`;
}

export default function AdminClient() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [stats, setStats] = useState<Stats | null>(null);
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [feedbacks, setFeedbacks] = useState<FeedbackRow[]>([]);
  const [tab, setTab] = useState<"jobs" | "users" | "feedback">("jobs");
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});

  const refreshMe = useCallback(async () => {
    try {
      const response = await fetch("/api/auth/me", { cache: "no-store" });
      const data = (await response.json()) as { user: Me | null };
      setMe(data.user);
      return data.user;
    } catch {
      setMe(null);
      return null;
    }
  }, []);

  const loadAll = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const [statsRes, jobsRes, usersRes, feedbackRes] = await Promise.all([
        fetch("/api/admin/stats?days=7", { cache: "no-store" }),
        fetch("/api/admin/jobs", { cache: "no-store" }),
        fetch("/api/admin/users", { cache: "no-store" }),
        fetch("/api/admin/feedbacks", { cache: "no-store" }),
      ]);
      if (statsRes.status === 401) {
        setMe(null);
        return;
      }
      if (!statsRes.ok || !jobsRes.ok || !usersRes.ok || !feedbackRes.ok) {
        throw new Error("管理数据加载失败");
      }
      setStats(await statsRes.json());
      setJobs((await jobsRes.json()).jobs ?? []);
      setUsers((await usersRes.json()).users ?? []);
      setFeedbacks((await feedbackRes.json()).feedbacks ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    refreshMe().then((user) => {
      if (user?.role === "admin") void loadAll();
    });
  }, [loadAll, refreshMe]);

  async function login() {
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = (await response.json()) as { user?: Me; error?: string };
      if (!response.ok || !data.user) {
        setError(data.error || "登录失败");
        return;
      }
      if (data.user.role !== "admin") {
        setError("当前账号没有管理权限");
        return;
      }
      setPassword("");
      setMe(data.user);
      await loadAll();
    } catch {
      setError("网络异常，请重试");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setMe(null);
    setStats(null);
  }

  async function replyFeedback(item: FeedbackRow, status: FeedbackRow["status"]) {
    const reply = (replyDrafts[item.id] ?? item.reply ?? "").trim();
    if (!reply && status === "processing") {
      setError("请填写回复内容，或选择其他状态");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/feedbacks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, action: "reply", reply, status }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "回复失败");
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : "回复失败");
    } finally {
      setBusy(false);
    }
  }

  if (me === undefined) return <div className="mx-auto h-48 max-w-md animate-pulse rounded-2xl bg-slate-100" />;

  if (!me || me.role !== "admin") {
    return (
      <div className="mx-auto max-w-sm rounded-2xl border border-slate-200 bg-white p-7">
        <h1 className="text-[20px] font-bold text-slate-900">管理后台登录</h1>
        <p className="mt-1.5 text-[13px] text-slate-500">使用部署时配置的管理员账号</p>
        <input
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          autoComplete="username"
          placeholder="管理员用户名"
          className="mt-5 h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-[14px] outline-none focus:border-sky-400"
        />
        <PasswordInput
          wrapperClassName="mt-3"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          onKeyDown={(event) => event.key === "Enter" && void login()}
          autoComplete="current-password"
          placeholder="密码"
          className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-[14px] outline-none focus:border-sky-400"
        />
        <button
          type="button"
          onClick={() => void login()}
          disabled={busy || !username.trim() || !password}
          className="mt-4 h-10 w-full rounded-xl bg-sky-500 text-[14px] font-semibold text-white hover:bg-sky-600 disabled:opacity-50"
        >
          {busy ? "登录中…" : "登录"}
        </button>
        {error && <p className="mt-3 text-[13px] text-red-600">{error}</p>}
      </div>
    );
  }

  const tools = Object.entries(stats?.byTool ?? {}).sort((a, b) => b[1].total - a[1].total);

  return (
    <div className="space-y-7">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold text-slate-900">管理后台</h1>
          <p className="mt-1 text-[13px] text-slate-500">社区免费版运行状态、任务、用户和反馈</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => void loadAll()} disabled={busy} className="h-9 rounded-lg border border-slate-200 bg-white px-3.5 text-[13px]">
            {busy ? "刷新中…" : "刷新数据"}
          </button>
          <Link href="/" className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-3.5 text-[13px]">返回首页</Link>
          <button type="button" onClick={() => void logout()} className="h-9 rounded-lg border border-slate-200 bg-white px-3.5 text-[13px]">退出</button>
        </div>
      </header>

      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-[13px] text-red-700">{error}</p>}

      {stats && (
        <>
          <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[
              ["注册用户", stats.users + stats.trials + stats.guests, "含邮箱账号与试用账号"],
              ["任务总数", stats.jobsTotal, `完成 ${stats.jobsDone} · 失败 ${stats.jobsFailed}`],
              ["最近 24 小时", stats.last24h.total, `${stats.last24h.users} 个账号提交`],
              ["队列与反馈", stats.queue.processing + stats.queue.lightQueued + stats.queue.heavyQueued, `处理中/排队 · 待处理反馈 ${stats.feedbacksOpen}`],
            ].map(([label, value, hint]) => (
              <div key={String(label)} className="rounded-2xl border border-slate-200 bg-white p-5">
                <p className="text-[13px] text-slate-500">{label}</p>
                <p className="mt-2 text-[28px] font-bold tabular-nums text-slate-900">{value}</p>
                <p className="mt-1 text-[12px] text-slate-400">{hint}</p>
              </div>
            ))}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="text-[16px] font-semibold text-slate-900">工具使用情况</h2>
            {tools.length === 0 ? <p className="mt-4 text-[13px] text-slate-400">暂无任务记录</p> : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[620px] text-left text-[13px]">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr><th className="py-2 pr-4">工具</th><th className="py-2 pr-4">总数</th><th className="py-2 pr-4">成功</th><th className="py-2 pr-4">失败</th><th className="py-2">平均处理</th></tr>
                  </thead>
                  <tbody>
                    {tools.map(([id, row]) => (
                      <tr key={id} className="border-b border-slate-100 text-slate-700">
                        <td className="py-2.5 pr-4 font-medium">{id}</td><td className="py-2.5 pr-4 tabular-nums">{row.total}</td>
                        <td className="py-2.5 pr-4 tabular-nums">{row.done}</td><td className="py-2.5 pr-4 tabular-nums">{row.failed}</td>
                        <td className="py-2.5 tabular-nums">{fmtDuration(row.avgMs)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap gap-2 border-b border-slate-100 pb-4">
          {([["jobs", `最近任务 (${jobs.length})`], ["users", `用户 (${users.length})`], ["feedback", `反馈 (${feedbacks.length})`]] as const).map(([id, label]) => (
            <button key={id} type="button" onClick={() => setTab(id)} className={`h-9 rounded-xl px-4 text-[13px] font-medium ${tab === id ? "bg-sky-500 text-white" : "bg-slate-100 text-slate-600"}`}>{label}</button>
          ))}
        </div>

        {tab === "jobs" && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[650px] text-left text-[13px]">
              <thead className="border-b border-slate-200 text-slate-500"><tr><th className="py-2 pr-4">时间</th><th className="py-2 pr-4">工具</th><th className="py-2 pr-4">状态</th><th className="py-2 pr-4">文件</th><th className="py-2">错误</th></tr></thead>
              <tbody>{jobs.map((job) => (
                <tr key={job.id} className="border-b border-slate-100 text-slate-700">
                  <td className="py-2.5 pr-4 whitespace-nowrap">{fmtTime(job.createdAt)}</td><td className="py-2.5 pr-4">{job.tool}</td>
                  <td className="py-2.5 pr-4">{STATUS_LABELS[job.status] ?? job.status}</td><td className="py-2.5 pr-4">{job.files}</td>
                  <td className="max-w-sm truncate py-2.5 text-red-600">{job.error || "—"}</td>
                </tr>
              ))}</tbody>
            </table>
            {jobs.length === 0 && <p className="py-8 text-center text-[13px] text-slate-400">暂无任务</p>}
          </div>
        )}

        {tab === "users" && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-[13px]">
              <thead className="border-b border-slate-200 text-slate-500"><tr><th className="py-2 pr-4">用户名</th><th className="py-2 pr-4">状态</th><th className="py-2 pr-4">来源</th><th className="py-2">创建时间</th></tr></thead>
              <tbody>{users.map((user) => (
                <tr key={user.id} className="border-b border-slate-100 text-slate-700">
                  <td className="py-2.5 pr-4">{user.username}</td><td className="py-2.5 pr-4">{STATUS_LABELS[user.status] ?? user.status}</td>
                  <td className="py-2.5 pr-4">{user.channel || "—"}</td><td className="py-2.5 whitespace-nowrap">{fmtTime(user.createdAt)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}

        {tab === "feedback" && (
          <div className="mt-4 space-y-4">
            {feedbacks.length === 0 && <p className="py-8 text-center text-[13px] text-slate-400">暂无反馈</p>}
            {feedbacks.map((item) => (
              <div key={item.id} className="rounded-xl border border-slate-200 p-4">
                <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
                  <span className="font-semibold text-slate-800">{item.username}</span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-600">{item.type === "bug" ? "问题" : "建议"}</span>
                  <span className="rounded bg-sky-50 px-2 py-0.5 text-sky-700">{STATUS_LABELS[item.status] ?? item.status}</span>
                  {item.tool && <span className="text-slate-400">{item.tool}</span>}
                  <span className="ml-auto text-slate-400">{fmtTime(item.createdAt)}</span>
                </div>
                <p className="mt-3 whitespace-pre-wrap text-[13.5px] leading-6 text-slate-700">{item.content}</p>
                {item.contact && <p className="mt-1 text-[12.5px] text-slate-500">联系方式：{item.contact}</p>}
                <textarea
                  value={replyDrafts[item.id] ?? item.reply ?? ""}
                  onChange={(event) => setReplyDrafts((previous) => ({ ...previous, [item.id]: event.target.value }))}
                  rows={2}
                  placeholder="回复内容"
                  className="mt-3 w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-[13px] outline-none focus:border-sky-400"
                />
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" disabled={busy} onClick={() => void replyFeedback(item, "processing")} className="rounded-lg bg-sky-600 px-3 py-1.5 text-[12.5px] text-white">回复并处理中</button>
                  <button type="button" disabled={busy} onClick={() => void replyFeedback(item, "resolved")} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[12.5px] text-white">标记已解决</button>
                  <button type="button" disabled={busy} onClick={() => void replyFeedback(item, "closed")} className="rounded-lg bg-slate-600 px-3 py-1.5 text-[12.5px] text-white">关闭</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
