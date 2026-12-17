"use client";

import { useCallback, useEffect, useState } from "react";

type Stats = {
  cards: number;
  pointsOutstanding: number;
  jobsTotal: number;
  jobsDone: number;
  jobsFailed: number;
  jobsProcessing: number;
  pointsSpent: number;
  byTool: { id: string; name: string; total: number; done: number; failed: number }[];
};

type KeyRow = { key: string; points: number; totalPoints: number; createdAt: number; note?: string; disabled: boolean };
type JobRow = { id: string; tool: string; status: string; cost: number; files: number; createdAt: number; error?: string };

function fmtTime(ts: number): string {
  return new Date(ts).toLocaleString("zh-CN", { hour12: false });
}

export default function AdminClient() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [stats, setStats] = useState<Stats | null>(null);
  const [cards, setCards] = useState<KeyRow[]>([]);
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [count, setCount] = useState("10");
  const [points, setPoints] = useState("5");
  const [note, setNote] = useState("");
  const [created, setCreated] = useState<string[]>([]);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);

  const loadAll = useCallback(async () => {
    const [rs, rk, rj] = await Promise.all([
      fetch("/api/admin/stats"),
      fetch("/api/admin/keys"),
      fetch("/api/admin/jobs"),
    ]);
    if (rs.status === 401) {
      setAuthed(false);
      return;
    }
    setAuthed(true);
    setStats(await rs.json());
    setCards((await rk.json()).cards);
    setJobs((await rj.json()).jobs);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function login() {
    setErr("");
    const r = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (!r.ok) {
      const d = await r.json();
      setErr(d.error || "登录失败");
      return;
    }
    setPassword("");
    loadAll();
  }

  async function generate() {
    setErr("");
    setCreated([]);
    const r = await fetch("/api/admin/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ count: Number(count), points: Number(points), note }),
    });
    const d = await r.json();
    if (!r.ok) {
      setErr(d.error || "生成失败");
      return;
    }
    setCreated(d.keys);
    loadAll();
  }

  async function copyCreated() {
    await navigator.clipboard.writeText(created.join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  if (authed === null) return <p className="text-sm text-gray-400">加载中…</p>;

  if (!authed) {
    return (
      <div className="mx-auto max-w-sm rounded-2xl bg-white p-8 shadow-sm">
        <h1 className="text-lg font-bold">管理后台</h1>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && login()}
          placeholder="管理密码"
          className="mt-4 w-full rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-amber-500"
        />
        <button
          onClick={login}
          className="mt-3 w-full rounded-lg bg-amber-500 py-2 font-medium text-white hover:bg-amber-600"
        >
          登录
        </button>
        {err && <p className="mt-2 text-sm text-red-500">{err}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <h1 className="text-xl font-bold">管理后台</h1>

      {stats && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: "卡密总数", value: stats.cards },
            { label: "未消耗点数", value: stats.pointsOutstanding },
            { label: "任务总数", value: stats.jobsTotal },
            { label: "消耗点数", value: stats.pointsSpent },
          ].map((s) => (
            <div key={s.label} className="rounded-xl bg-white p-4 shadow-sm">
              <p className="text-xs text-gray-400">{s.label}</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{s.value}</p>
            </div>
          ))}
        </div>
      )}

      <section className="rounded-2xl bg-white p-6 shadow-sm">
        <h2 className="font-semibold">生成卡密</h2>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="mb-1 block text-gray-500">数量</span>
            <input
              type="number"
              value={count}
              min={1}
              max={200}
              onChange={(e) => setCount(e.target.value)}
              className="w-24 rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-amber-500"
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-gray-500">每张点数</span>
            <input
              type="number"
              value={points}
              min={1}
              onChange={(e) => setPoints(e.target.value)}
              className="w-24 rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-amber-500"
            />
          </label>
          <label className="flex-1 text-sm">
            <span className="mb-1 block text-gray-500">备注（可选，如「体验卡-12月第1批」）</span>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-amber-500"
            />
          </label>
          <button
            onClick={generate}
            className="rounded-lg bg-amber-500 px-6 py-2 font-medium text-white hover:bg-amber-600"
          >
            生成
          </button>
        </div>
        {err && <p className="mt-2 text-sm text-red-500">{err}</p>}
        {created.length > 0 && (
          <div className="mt-4">
            <div className="flex items-center justify-between">
              <span className="text-sm text-gray-500">新卡密 {created.length} 张：</span>
              <button onClick={copyCreated} className="text-sm text-amber-600 hover:underline">
                {copied ? "已复制" : "复制全部"}
              </button>
            </div>
            <textarea
              readOnly
              value={created.join("\n")}
              rows={Math.min(8, created.length)}
              className="mt-2 w-full rounded-lg border border-gray-200 bg-gray-50 p-3 font-mono text-sm"
            />
          </div>
        )}
      </section>

      <section className="rounded-2xl bg-white p-6 shadow-sm">
        <h2 className="font-semibold">最近卡密（最多 200 张）</h2>
        <div className="mt-3 max-h-96 overflow-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-gray-400">
              <tr>
                <th className="py-1.5 pr-4">卡密</th>
                <th className="py-1.5 pr-4">剩余/总点数</th>
                <th className="py-1.5 pr-4">生成时间</th>
                <th className="py-1.5">备注</th>
              </tr>
            </thead>
            <tbody>
              {cards.map((c) => (
                <tr key={c.key} className="border-t border-gray-100">
                  <td className="py-1.5 pr-4 font-mono">{c.key}</td>
                  <td className="py-1.5 pr-4 tabular-nums">
                    {c.points}/{c.totalPoints}
                  </td>
                  <td className="py-1.5 pr-4 text-gray-400">{fmtTime(c.createdAt)}</td>
                  <td className="py-1.5 text-gray-500">{c.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-2xl bg-white p-6 shadow-sm">
        <h2 className="font-semibold">最近任务</h2>
        <div className="mt-3 max-h-96 overflow-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-gray-400">
              <tr>
                <th className="py-1.5 pr-4">时间</th>
                <th className="py-1.5 pr-4">工具</th>
                <th className="py-1.5 pr-4">状态</th>
                <th className="py-1.5 pr-4">扣点</th>
                <th className="py-1.5">备注</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((j) => (
                <tr key={j.id} className="border-t border-gray-100">
                  <td className="py-1.5 pr-4 text-gray-400">{fmtTime(j.createdAt)}</td>
                  <td className="py-1.5 pr-4">{j.tool}</td>
                  <td className="py-1.5 pr-4">
                    <span
                      className={
                        j.status === "done"
                          ? "text-green-600"
                          : j.status === "failed"
                            ? "text-red-500"
                            : "text-amber-600"
                      }
                    >
                      {j.status === "done" ? "完成" : j.status === "failed" ? "失败" : "进行中"}
                    </span>
                  </td>
                  <td className="py-1.5 pr-4 tabular-nums">{j.cost}</td>
                  <td className="py-1.5 text-gray-400">{j.error || `${j.files} 个文件`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
