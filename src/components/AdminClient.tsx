"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { formatPrice, POINTS_PACKAGES, TOOLS } from "@/lib/pricing";
import PasswordInput from "./PasswordInput";

type Stats = {
  trials: number;
  guests: number;
  last24h: { users: number; total: number; done: number; failed: number; unlocks: number; refunded: number };
  queue: {
    lightQueued: number;
    heavyQueued: number;
    processing: number;
    lightConcurrency: number;
    heavyConcurrency: number;
  };
  dependencies: Record<string, boolean>;
  users: number;
  pointsOutstanding: number;
  cards: number;
  cardPointsOutstanding: number;
  cardsAvailable: number;
  ordersTotal: number;
  ordersPaid: number;
  revenueCents: number;
  jobsTotal: number;
  jobsDone: number;
  jobsFailed: number;
  jobsProcessing: number;
  pointsSpent: number;
  byTool: { id: string; name: string; total: number; done: number; failed: number; avgMs: number }[];
  funnel: {
    days: number;
    since: number;
    returningVisitors: number;
    stages: {
      key: string;
      label: string;
      visitors: number;
      events: number;
      fromPrev: number | null;
      fromStart: number | null;
    }[];
    byTool: {
      tool: string;
      name: string;
      toolViews: number;
      fileSelected: number;
      submitted: number;
      completed: number;
      unlocked: number;
      failed: number;
      avgMs: number;
    }[];
    daily: {
      day: string;
      visits: number;
      toolViews: number;
      submitted: number;
      completed: number;
      unlocked: number;
    }[];
    channels: {
      channel: string;
      visitors: number;
      toolViews: number;
      submitted: number;
      completed: number;
      unlocked: number;
      redeemed: number;
    }[];
    business: {
      paidOrders: number;
      revenueCents: number;
      cardsRedeemed: number;
      cardPoints: number;
      refunds: number;
      refundedPoints: number;
    };
  };
  channels: { channel: string; users: number; cardsRedeemed: number; paidOrders: number; revenueCents: number }[];
  feedbacksTotal: number;
  feedbacksOpen: number;
};

type KeyRow = {
  key: string;
  points: number;
  totalPoints: number;
  status: "active" | "used" | "disabled";
  createdAt: number;
  note?: string;
  channel?: string;
};

type UserRow = {
  id: number;
  username: string;
  points: number;
  status: "active" | "disabled";
  channel?: string;
  createdAt: number;
};

type OrderRow = {
  orderNo: string;
  userId: number;
  packageId: string;
  points: number;
  amountCents: number;
  status: "pending" | "paid" | "expired";
  provider: string;
  createdAt: number;
  paidAt?: number;
};

type JobRow = {
  id: string;
  tool: string;
  status: string;
  cost: number;
  files: number;
  createdAt: number;
  error?: string;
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
  compensationPoints: number;
  createdAt: number;
};

type MeUser = { id: number; username: string; points: number; role: "user" | "admin" };

function fmtTime(ts: number): string {
  return new Date(ts).toLocaleString("zh-CN", { hour12: false });
}

const TOOL_NAME_MAP = Object.fromEntries(TOOLS.map((t) => [t.id, t.name]));

const FEEDBACK_STATUS: Record<FeedbackRow["status"], { label: string; cls: string }> = {
  open: { label: "待处理", cls: "bg-amber-50 text-amber-700" },
  processing: { label: "处理中", cls: "bg-sky-50 text-sky-700" },
  resolved: { label: "已解决", cls: "bg-emerald-50 text-emerald-700" },
  closed: { label: "已关闭", cls: "bg-slate-100 text-slate-500" },
};

export default function AdminClient() {
  // me === undefined 表示会话状态加载中；null 未登录；普通用户 → 无权限页；admin → 控制台
  const [me, setMe] = useState<MeUser | null | undefined>(undefined);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [stats, setStats] = useState<Stats | null>(null);
  const [cards, setCards] = useState<KeyRow[]>([]);
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [feedbacks, setFeedbacks] = useState<FeedbackRow[]>([]);
  const [signupBonus, setSignupBonus] = useState<number | null>(null);
  const [signupBonusInput, setSignupBonusInput] = useState("");
  const [taskBonusInput, setTaskBonusInput] = useState("");
  const [firstRechargeInput, setFirstRechargeInput] = useState("");
  const [xianyuKeywordInput, setXianyuKeywordInput] = useState("");
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [count, setCount] = useState("10");
  const [points, setPoints] = useState("5");
  const [note, setNote] = useState("");
  const [channel, setChannel] = useState("");
  const [created, setCreated] = useState<string[]>([]);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [rangeDays, setRangeDays] = useState(7);
  const [tab, setTab] = useState<"cards" | "jobs" | "users" | "orders" | "feedback">("cards");
  const [cardSearch, setCardSearch] = useState("");
  const [userSearch, setUserSearch] = useState("");
  const [fbActiveId, setFbActiveId] = useState<number | null>(null);
  const [fbReply, setFbReply] = useState("");
  const [fbStatus, setFbStatus] = useState<FeedbackRow["status"]>("processing");
  const [fbPoints, setFbPoints] = useState("");
  const [fbMsg, setFbMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [fbBusy, setFbBusy] = useState(false);

  const refreshMe = useCallback(async (): Promise<MeUser | null> => {
    try {
      const r = await fetch("/api/auth/me");
      const d = (await r.json()) as { user: MeUser | null };
      setMe(d.user);
      return d.user;
    } catch {
      setMe(null);
      return null;
    }
  }, []);

  const loadAll = useCallback(async (): Promise<boolean> => {
    setRefreshing(true);
    try {
      const [rs, rk, rj, ru, ro, rset, rf] = await Promise.all([
        fetch(`/api/admin/stats?days=${rangeDays}`),
        fetch("/api/admin/keys"),
        fetch("/api/admin/jobs"),
        fetch("/api/admin/users"),
        fetch("/api/admin/orders"),
        fetch("/api/admin/settings"),
        fetch("/api/admin/feedbacks"),
      ]);
      if (rs.status === 401) {
        setMe(null);
        return false;
      }
      setStats(await rs.json());
      setCards((await rk.json()).cards);
      setJobs((await rj.json()).jobs);
      setUsers((await ru.json()).users);
      setOrders((await ro.json()).orders);
      setFeedbacks((await rf.json()).feedbacks);
      const settingsData = (await rset.json()) as {
        signupBonusPoints: number;
        taskBonusPoints: number;
        firstRechargeBonusPoints: number;
        xianyuKeyword: string;
      };
      setSignupBonus(settingsData.signupBonusPoints);
      setSignupBonusInput(String(settingsData.signupBonusPoints));
      setTaskBonusInput(String(settingsData.taskBonusPoints));
      setFirstRechargeInput(String(settingsData.firstRechargeBonusPoints));
      setXianyuKeywordInput(settingsData.xianyuKeyword);
      return true;
    } finally {
      setRefreshing(false);
    }
  }, [rangeDays]);

  useEffect(() => {
    refreshMe().then((u) => {
      if (u?.role === "admin") loadAll();
    });
    const h = () => {
      refreshMe().then((u) => {
        if (u?.role === "admin") loadAll();
      });
    };
    window.addEventListener("tb:refresh", h);
    return () => window.removeEventListener("tb:refresh", h);
  }, [loadAll, refreshMe]);

  async function login() {
    setErr("");
    const r = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: username.trim(), password }),
    });
    const d = (await r.json()) as { user?: MeUser; error?: string };
    if (!r.ok || !d.user) {
      setErr(d.error || "登录失败");
      return;
    }
    setPassword("");
    setMe(d.user);
    if (d.user.role === "admin") loadAll();
    window.dispatchEvent(new Event("tb:refresh"));
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setMe(null);
    setUsername("");
    setErr("");
    window.dispatchEvent(new Event("tb:refresh"));
  }

  async function generate() {
    setErr("");
    setCreated([]);
    const r = await fetch("/api/admin/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ count: Number(count), points: Number(points), note, channel: channel.trim() }),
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

  async function copySingleKey(k: string) {
    await navigator.clipboard.writeText(k);
    setCopiedKey(k);
    setTimeout(() => setCopiedKey(null), 1500);
  }

  function applyPreset(pkgId: string) {
    const pkg = POINTS_PACKAGES.find((p) => p.id === pkgId);
    if (!pkg) return;
    setPoints(String(pkg.points));
    const now = new Date();
    setNote(`${pkg.name}-${now.getMonth() + 1}月${now.getDate()}日`);
  }

  function openFeedback(f: FeedbackRow) {
    setFbActiveId(f.id);
    setFbReply(f.reply ?? "");
    setFbStatus(f.status === "open" ? "processing" : f.status);
    setFbPoints("");
    setFbMsg(null);
  }

  async function feedbackAction(action: "reply" | "compensate") {
    if (!fbActiveId || fbBusy) return;
    setFbBusy(true);
    setFbMsg(null);
    try {
      const r = await fetch("/api/admin/feedbacks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: fbActiveId,
          action,
          reply: fbReply,
          status: fbStatus,
          points: Number(fbPoints),
        }),
      });
      const d = (await r.json()) as { error?: string };
      if (!r.ok) {
        setFbMsg({ ok: false, text: d.error || "操作失败" });
        return;
      }
      setFbMsg({ ok: true, text: action === "compensate" ? "补偿已发到用户账户" : "已保存" });
      if (action === "compensate") setFbPoints("");
      await loadAll();
    } finally {
      setFbBusy(false);
    }
  }

  const filteredCards = useMemo(() => {
    const q = cardSearch.trim().toLowerCase();
    if (!q) return cards;
    return cards.filter(
      (c) =>
        c.key.toLowerCase().includes(q) ||
        (c.note && c.note.toLowerCase().includes(q)) ||
        (c.channel && c.channel.toLowerCase().includes(q))
    );
  }, [cards, cardSearch]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => u.username.toLowerCase().includes(q));
  }, [users, userSearch]);

  const sortedByTool = useMemo(() => {
    if (!stats?.byTool) return [];
    return [...stats.byTool].sort((a, b) => b.total - a.total);
  }, [stats]);

  const maxToolJobs = useMemo(() => {
    return Math.max(1, ...sortedByTool.map((t) => t.total));
  }, [sortedByTool]);

  if (me === undefined) {
    return (
      <div className="flex items-center justify-center py-20 text-[14px] text-slate-400">
        加载中…
      </div>
    );
  }

  if (me && me.role !== "admin") {
    return (
      <div className="mx-auto max-w-sm rounded-2xl border border-slate-200/80 bg-white p-8 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-red-50 text-[18px] text-red-500">
          !
        </div>
        <h1 className="mt-4 text-[19px] font-bold tracking-[-0.02em] text-slate-900">没有权限</h1>
        <p className="mt-2 text-[13px] leading-[1.7] text-slate-400">
          当前登录的是普通账号「{me.username}」，<br />
          请退出登录后使用管理员账号登录管理后台。
        </p>
        <button
          onClick={logout}
          className="mt-5 h-10.5 w-full rounded-xl bg-sky-500 text-[14px] font-semibold text-white transition hover:bg-sky-600"
        >
          退出登录
        </button>
      </div>
    );
  }

  if (!me) {
    return (
      <div className="mx-auto max-w-sm rounded-2xl border border-slate-200/80 bg-white p-8">
        <h1 className="text-[20px] font-bold tracking-[-0.02em] text-slate-900">管理后台</h1>
        <p className="mt-1.5 text-[13px] text-slate-400">使用管理员账号登录（默认 admin，密码来自部署时的 ADMIN_PASSWORD）</p>
        <input
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && login()}
          autoComplete="username"
          placeholder="管理员用户名"
          className="mt-5 h-10.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-[14px] outline-none focus:border-sky-400 focus:bg-white focus:ring-2 focus:ring-sky-500/15"
        />
        <PasswordInput
          wrapperClassName="mt-3"
          aria-label="管理员密码"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && login()}
          autoComplete="current-password"
          placeholder="密码"
          className="h-10.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-[14px] outline-none focus:border-sky-400 focus:bg-white focus:ring-2 focus:ring-sky-500/15"
        />
        <button
          onClick={login}
          className="mt-3.5 h-10.5 w-full rounded-xl bg-sky-500 text-[14px] font-semibold text-white transition hover:bg-sky-600"
        >
          登录
        </button>
        {err && <p className="mt-2.5 text-[13px] text-red-500">{err}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-7">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-[-0.02em] text-slate-900">管理后台</h1>
          <p className="mt-1 text-[13px] text-slate-400">
            批量生成卡密、监控点数余量与工具调用热度
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={loadAll}
            disabled={refreshing}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3.5 text-[13px] font-medium text-slate-600 transition hover:border-sky-300 hover:text-sky-700 disabled:opacity-50"
          >
            {refreshing ? "刷新中…" : "刷新数据"}
          </button>
          <Link
            href="/"
            className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-3.5 text-[13px] font-medium text-slate-600 transition hover:border-sky-300 hover:text-sky-700"
          >
            返回首页
          </Link>
          <button
            onClick={logout}
            className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-3.5 text-[13px] font-medium text-slate-600 transition hover:border-red-300 hover:text-red-600"
          >
            退出登录
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      {stats && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5">
            <p className="text-[13px] text-slate-400">注册用户</p>
            <p className="mt-2 text-[28px] font-bold leading-none tracking-[-0.025em] tabular-nums text-slate-900">
              {stats.users}
            </p>
            <p className="mt-2 text-xs text-slate-500">另有试用 {stats.trials} · 其他临时账号 {stats.guests}</p>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5">
            <p className="text-[13px] text-slate-400">用户剩余点数</p>
            <p className="mt-2 text-[28px] font-bold leading-none tracking-[-0.025em] tabular-nums text-sky-600">
              {stats.pointsOutstanding}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5">
            <p className="text-[13px] text-slate-500">站内已付订单（{stats.ordersPaid} 笔，不含闲鱼）</p>
            <p className="mt-2 text-[28px] font-bold leading-none tracking-[-0.025em] tabular-nums text-emerald-600">
              {formatPrice(stats.revenueCents)}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5">
            <p className="text-[13px] text-slate-400">卡密库存（可用 {stats.cardsAvailable}）</p>
            <p className="mt-2 text-[28px] font-bold leading-none tracking-[-0.025em] tabular-nums text-slate-900">
              {stats.cardPointsOutstanding}
            </p>
            <p className="mt-2 text-[12px] tabular-nums text-slate-400">共 {stats.cards} 张未消耗点数</p>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5">
            <p className="text-[13px] text-slate-400">任务总数</p>
            <p className="mt-2 text-[28px] font-bold leading-none tracking-[-0.025em] tabular-nums text-slate-900">
              {stats.jobsTotal}
            </p>
            <p className="mt-2 text-[12px] tabular-nums text-slate-400">
              成功 {stats.jobsDone} · 失败 {stats.jobsFailed}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5">
            <p className="text-[13px] text-slate-500">累计消耗点数（含解锁）</p>
            <p className="mt-2 text-[28px] font-bold leading-none tracking-[-0.025em] tabular-nums text-slate-900">
              {stats.pointsSpent}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5">
            <p className="text-[13px] text-slate-400">待处理反馈</p>
            <p
              className={`mt-2 text-[28px] font-bold leading-none tracking-[-0.025em] tabular-nums ${
                stats.feedbacksOpen > 0 ? "text-amber-600" : "text-slate-900"
              }`}
            >
              {stats.feedbacksOpen}
            </p>
            <p className="mt-2 text-[12px] tabular-nums text-slate-400">累计 {stats.feedbacksTotal} 条</p>
          </div>
        </div>
      )}

      {/* Settings */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-7">
        <h2 className="text-[15.5px] font-semibold text-slate-900">站点设置</h2>
        <p className="mt-1 text-[13px] text-slate-400">
          赠送节奏与闲鱼复购引导，保存后立即生效；赠送点数建议低于闲鱼最低档卡密面值，避免买家觉得卡密白买
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-[13px] text-slate-500">注册直送点数</span>
            <input
              type="number"
              value={signupBonusInput}
              min={0}
              max={10000}
              onChange={(e) => {
                setSignupBonusInput(e.target.value);
                setSettingsSaved(false);
              }}
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 text-[14px] tabular-nums outline-none focus:border-sky-400 focus:bg-white"
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[13px] text-slate-500">首次扣点任务成功奖励（不含解锁，0 关闭）</span>
            <input
              type="number"
              value={taskBonusInput}
              min={0}
              max={10000}
              onChange={(e) => {
                setTaskBonusInput(e.target.value);
                setSettingsSaved(false);
              }}
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 text-[14px] tabular-nums outline-none focus:border-sky-400 focus:bg-white"
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[13px] text-slate-500">首充加送点数（仅在线购买，0 = 关闭）</span>
            <input
              type="number"
              value={firstRechargeInput}
              min={0}
              max={10000}
              onChange={(e) => {
                setFirstRechargeInput(e.target.value);
                setSettingsSaved(false);
              }}
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 text-[14px] tabular-nums outline-none focus:border-sky-400 focus:bg-white"
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[13px] text-slate-500">
              闲鱼搜索词（引导复购，空 = 不显示；不要填微信号等站外引流词）
            </span>
            <input
              value={xianyuKeywordInput}
              maxLength={32}
              placeholder="如 你的店铺名或商品关键词"
              onChange={(e) => {
                setXianyuKeywordInput(e.target.value);
                setSettingsSaved(false);
              }}
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 text-[14px] outline-none focus:border-sky-400 focus:bg-white"
            />
          </label>
        </div>
        <div className="mt-4 flex items-center gap-3">
          <button
            type="button"
            onClick={async () => {
              const r = await fetch("/api/admin/settings", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  signupBonusPoints: Number(signupBonusInput),
                  taskBonusPoints: Number(taskBonusInput),
                  firstRechargeBonusPoints: Number(firstRechargeInput),
                  xianyuKeyword: xianyuKeywordInput,
                }),
              });
              const d = (await r.json()) as { signupBonusPoints?: number; error?: string };
              if (r.ok) {
                setSignupBonus(d.signupBonusPoints ?? null);
                setSettingsSaved(true);
              } else {
                setErr(d.error || "保存失败");
              }
            }}
            className="h-10 rounded-xl bg-sky-500 px-5 text-[13.5px] font-semibold text-white transition hover:bg-sky-600"
          >
            保存设置
          </button>
          {settingsSaved && <span className="text-[13px] text-emerald-600">已保存</span>}
        </div>
      </section>

      {/* Generator + Tool Analytics */}
      <div className="grid gap-6 lg:grid-cols-5">
        <section className="rounded-2xl border border-slate-200/80 bg-white p-7 lg:col-span-3">
          <h2 className="text-[15.5px] font-semibold text-slate-900">批量生成卡密</h2>

          <div className="mt-4 flex flex-wrap gap-2">
            {POINTS_PACKAGES.map((pkg) => (
              <button
                key={pkg.id}
                type="button"
                onClick={() => applyPreset(pkg.id)}
                className="h-8 rounded-lg border border-sky-200/80 bg-sky-50 px-3 text-[12.5px] font-medium text-sky-700 transition hover:bg-sky-100"
              >
                {pkg.name} · {pkg.points}点
              </button>
            ))}
          </div>

          <div className="mt-4 grid gap-3.5 sm:grid-cols-12">
            <label className="sm:col-span-3">
              <span className="mb-1.5 block text-[13px] text-slate-500">数量</span>
              <input
                type="number"
                value={count}
                min={1}
                max={200}
                onChange={(e) => setCount(e.target.value)}
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 text-[14px] tabular-nums outline-none focus:border-sky-400 focus:bg-white"
              />
            </label>
            <label className="sm:col-span-3">
              <span className="mb-1.5 block text-[13px] text-slate-500">每张点数</span>
              <input
                type="number"
                value={points}
                min={1}
                onChange={(e) => setPoints(e.target.value)}
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 text-[14px] tabular-nums outline-none focus:border-sky-400 focus:bg-white"
              />
            </label>
            <label className="sm:col-span-6">
              <span className="mb-1.5 block text-[13px] text-slate-500">备注（可选）</span>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="如 体验卡-12月第1批"
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 text-[14px] outline-none focus:border-sky-400 focus:bg-white"
              />
            </label>
            <label className="sm:col-span-6">
              <span className="mb-1.5 block text-[13px] text-slate-500">
                投放渠道（可选，如 闲鱼-视频压缩；用于渠道引流统计）
              </span>
              <input
                value={channel}
                maxLength={32}
                onChange={(e) => setChannel(e.target.value)}
                placeholder="如 闲鱼-视频压缩"
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 text-[14px] outline-none focus:border-sky-400 focus:bg-white"
              />
            </label>
          </div>

          <div className="mt-5 flex items-center gap-3">
            <button
              onClick={generate}
              className="h-10 rounded-xl bg-sky-500 px-6 text-[14px] font-semibold text-white transition hover:bg-sky-600"
            >
              生成卡密
            </button>
            {err && <p className="text-[13px] text-red-500">{err}</p>}
          </div>

          {created.length > 0 && (
            <div className="mt-5 rounded-xl border border-sky-200/80 bg-sky-50/40 p-4">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-medium text-sky-900">
                  新生成 {created.length} 张卡密
                </span>
                <button
                  onClick={copyCreated}
                  className="h-7.5 rounded-lg bg-sky-500 px-3 text-[12.5px] font-medium text-white transition hover:bg-sky-600"
                >
                  {copied ? "已复制" : "复制全部"}
                </button>
              </div>
              <textarea
                readOnly
                value={created.join("\n")}
                rows={Math.min(7, created.length)}
                className="mt-3 w-full rounded-lg border border-slate-200 bg-white p-3.5 font-mono text-[13px] leading-6 text-slate-800 outline-none"
              />
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200/80 bg-white p-7 lg:col-span-2">
          <h2 className="text-[15.5px] font-semibold text-slate-900">工具调用热度</h2>
          {sortedByTool.length === 0 ? (
            <p className="mt-8 text-center text-[13px] text-slate-400">暂无任务数据</p>
          ) : (
            <ul className="mt-5 space-y-3.5">
              {sortedByTool.map((item) => {
                const pct = Math.round((item.total / maxToolJobs) * 100);
                return (
                  <li key={item.id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-[13px]">
                      <span className="text-slate-700">{item.name}</span>
                      <span className="tabular-nums text-slate-500">
                        <b className="text-slate-800">{item.total}</b> 次
                        {item.avgMs > 0 && ` · 平均 ${(item.avgMs / 1000).toFixed(1)} 秒`}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-sky-400"
                        style={{ width: `${Math.max(item.total > 0 ? 5 : 0, pct)}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {stats && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
          <h2 className="font-semibold text-slate-900">近 24 小时</h2>
          <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {Object.entries({
              提交用户: stats.last24h.users, 提交任务: stats.last24h.total,
              其中成功: stats.last24h.done, 其中失败: stats.last24h.failed,
              解锁次数: stats.last24h.unlocks, 退回点数: stats.last24h.refunded,
            }).map(([label, value]) => (
              <div key={label}>
                <dt className="text-sm text-slate-600">{label}</dt>
                <dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-[13px] text-slate-600">
            队列：处理中 {stats.queue.processing} · 轻量排队 {stats.queue.lightQueued} · 重型排队{" "}
            {stats.queue.heavyQueued}（并发上限 {stats.queue.lightConcurrency}，重型{" "}
            {stats.queue.heavyConcurrency}）
          </p>
          <h3 className="mt-5 border-t border-slate-100 pt-4 text-sm font-medium">运行依赖检查（文件与程序）</h3>
          <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {Object.entries(stats.dependencies).map(([label, ok]) => (
              <li key={label} className={ok ? "text-emerald-700" : "text-red-700"}>
                {label} · {ok ? "已检测到" : "未就绪"}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Conversion funnel */}
      {stats && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-[15.5px] font-semibold text-slate-900">转化漏斗</h2>
              <p className="mt-1 text-[13px] text-slate-400">
                按匿名访客 ID 去重，不记录文件名、文件内容或联系方式
              </p>
            </div>
            <select
              aria-label="统计周期"
              value={rangeDays}
              onChange={(e) => setRangeDays(Number(e.target.value))}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-[13px] text-slate-700"
            >
              <option value={7}>最近 7 天</option>
              <option value={30}>最近 30 天</option>
            </select>
          </div>
          {stats.funnel.stages[0]?.visitors === 0 ? (
            <p className="mt-8 rounded-xl border border-dashed border-slate-200 py-9 text-center text-[13px] text-slate-400">
              还没有漏斗数据。浏览器访问首页或工具页后会自动开始记录。
            </p>
          ) : (
            <>
              <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {stats.funnel.stages.map((stage, index) => {
                  const start = stats.funnel.stages[0]?.visitors ?? 0;
                  const width = start > 0
                    ? Math.max(stage.visitors > 0 ? 4 : 0, Math.round((stage.visitors / start) * 100))
                    : 0;
                  return (
                    <div key={stage.key} className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-medium text-slate-700">
                          {index + 1}. {stage.label}
                        </span>
                        {stage.fromPrev !== null && (
                          <span className="text-[12px] tabular-nums text-slate-400">
                            上步 {stage.fromPrev}%
                          </span>
                        )}
                      </div>
                      <p className="mt-2 text-[24px] font-bold leading-none tabular-nums text-slate-900">
                        {stage.visitors}
                        <span className="ml-1.5 text-[12px] font-normal text-slate-500">位访客</span>
                      </p>
                      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-200/80">
                        <div className="h-full rounded-full bg-sky-500" style={{ width: `${width}%` }} />
                      </div>
                      <p className="mt-2 text-[11.5px] tabular-nums text-slate-400">
                        {stage.events} 次事件 · 占访问 {stage.fromStart ?? 0}%
                      </p>
                    </div>
                  );
                })}
              </div>
              <p className="mt-3 text-[12.5px] text-slate-500">
                期内回访 {stats.funnel.returningVisitors} 人（不同日期至少访问 2 次）。
                解锁与兑换可能发生在提交前后，阶段间不要求严格先后。
              </p>
            </>
          )}

          <div className="mt-6 grid gap-3 border-t border-slate-100 pt-5 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                label: "期内解锁事件",
                value: stats.funnel.stages.find((x) => x.key === "unlocked")?.events ?? 0,
                suffix: "次",
              },
              {
                label: "期内卡密兑换",
                value: stats.funnel.business.cardsRedeemed,
                suffix: `张 · ${stats.funnel.business.cardPoints} 点`,
              },
              {
                label: "期内退款",
                value: stats.funnel.business.refunds,
                suffix: `次 · ${stats.funnel.business.refundedPoints} 点`,
              },
              {
                label: "站内已付收入",
                value: formatPrice(stats.funnel.business.revenueCents),
                suffix: `${stats.funnel.business.paidOrders} 笔`,
              },
            ].map((item) => (
              <div key={item.label} className="rounded-xl border border-slate-200/80 bg-white p-4">
                <p className="text-[12.5px] text-slate-500">{item.label}</p>
                <p className="mt-1.5 text-[22px] font-bold leading-none tabular-nums text-slate-900">{item.value}</p>
                <p className="mt-2 text-[11.5px] text-slate-400">{item.suffix}</p>
              </div>
            ))}
          </div>

          {stats.funnel.byTool.length > 0 && (
            <div className="mt-6 border-t border-slate-100 pt-5">
              <h3 className="text-sm font-medium text-slate-800">按工具转化（去重访客）</h3>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[820px] text-[13px]">
                  <thead className="text-left text-[12px] text-slate-400">
                    <tr>
                      <th className="pb-2 pr-4 font-medium">工具</th>
                      <th className="pb-2 pr-4 font-medium">打开工具</th>
                      <th className="pb-2 pr-4 font-medium">选择文件</th>
                      <th className="pb-2 pr-4 font-medium">提交任务</th>
                      <th className="pb-2 pr-4 font-medium">处理完成</th>
                      <th className="pb-2 pr-4 font-medium">解锁结果</th>
                      <th className="pb-2 pr-4 font-medium">失败</th>
                      <th className="pb-2 pr-4 font-medium">平均耗时</th>
                      <th className="pb-2 font-medium">打开→提交</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {stats.funnel.byTool.slice(0, 12).map((row) => (
                      <tr key={row.tool}>
                        <td className="py-2.5 pr-4 font-medium text-slate-700">{row.name}</td>
                        <td className="py-2.5 pr-4 tabular-nums text-slate-600">{row.toolViews}</td>
                        <td className="py-2.5 pr-4 tabular-nums text-slate-600">{row.fileSelected}</td>
                        <td className="py-2.5 pr-4 tabular-nums text-slate-600">{row.submitted}</td>
                        <td className="py-2.5 pr-4 tabular-nums text-slate-600">{row.completed}</td>
                        <td className="py-2.5 pr-4 tabular-nums text-slate-600">{row.unlocked}</td>
                        <td className="py-2.5 pr-4 tabular-nums text-slate-600">{row.failed}</td>
                        <td className="py-2.5 pr-4 tabular-nums text-slate-600">
                          {row.avgMs > 0 ? `${(row.avgMs / 1000).toFixed(1)} 秒` : "—"}
                        </td>
                        <td className="py-2.5 tabular-nums font-medium text-sky-700">
                          {row.toolViews > 0 ? Math.round((row.submitted / row.toolViews) * 100) : 0}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {stats.funnel.daily.some((d) => d.visits > 0 || d.submitted > 0) && (
            <div className="mt-6 border-t border-slate-100 pt-5">
              <h3 className="text-sm font-medium text-slate-800">每日趋势（去重访客）</h3>
              <div className="mt-3 max-h-72 space-y-2 overflow-auto pr-1">
                {stats.funnel.daily.map((day) => {
                  const max = Math.max(1, ...stats.funnel.daily.map((item) => item.visits));
                  return (
                    <div key={day.day} className="grid grid-cols-[44px_1fr_auto] items-center gap-3 text-[12.5px]">
                      <span className="tabular-nums text-slate-400">{day.day}</span>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-sky-400"
                          style={{ width: `${Math.max(day.visits > 0 ? 3 : 0, Math.round((day.visits / max) * 100))}%` }}
                        />
                      </div>
                      <span className="tabular-nums text-slate-500">
                        访问 {day.visits} · 提交 {day.submitted} · 完成 {day.completed}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {stats.funnel.channels.length > 0 && (
            <div className="mt-6 border-t border-slate-100 pt-5">
              <h3 className="text-sm font-medium text-slate-800">渠道转化（去重访客）</h3>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[680px] text-[13px]">
                  <thead className="text-left text-[12px] text-slate-400">
                    <tr>
                      <th className="pb-2 pr-4 font-medium">渠道</th>
                      <th className="pb-2 pr-4 font-medium">访问</th>
                      <th className="pb-2 pr-4 font-medium">打开工具</th>
                      <th className="pb-2 pr-4 font-medium">提交任务</th>
                      <th className="pb-2 pr-4 font-medium">处理完成</th>
                      <th className="pb-2 pr-4 font-medium">解锁结果</th>
                      <th className="pb-2 font-medium">兑换卡密</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {stats.funnel.channels.map((row) => (
                      <tr key={row.channel}>
                        <td className="py-2.5 pr-4 font-medium text-slate-700">{row.channel}</td>
                        <td className="py-2.5 pr-4 tabular-nums text-slate-600">{row.visitors}</td>
                        <td className="py-2.5 pr-4 tabular-nums text-slate-600">{row.toolViews}</td>
                        <td className="py-2.5 pr-4 tabular-nums text-slate-600">{row.submitted}</td>
                        <td className="py-2.5 pr-4 tabular-nums text-slate-600">{row.completed}</td>
                        <td className="py-2.5 pr-4 tabular-nums text-slate-600">{row.unlocked}</td>
                        <td className="py-2.5 tabular-nums text-slate-600">{row.redeemed}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Channel attribution */}
      {stats && stats.channels.length > 0 && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-7">
          <h2 className="text-[15.5px] font-semibold text-slate-900">渠道引流效果</h2>
          <p className="mt-1 text-[13px] text-slate-400">
            按注册来源（?ref=）与卡密投放渠道聚合，用于决定加大哪个闲鱼商品的投放
          </p>
          <div className="mt-4 max-h-72 overflow-auto">
            <table className="w-full text-[13.5px]">
              <thead className="sticky top-0 bg-white text-left text-[12.5px] text-slate-400">
                <tr>
                  <th className="py-2.5 pr-4 font-medium">渠道</th>
                  <th className="py-2.5 pr-4 font-medium">账号（不含试用）</th>
                  <th className="py-2.5 pr-4 font-medium">已兑换卡密</th>
                  <th className="py-2.5 pr-4 font-medium">已付订单</th>
                  <th className="py-2.5 font-medium">收入</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stats.channels.map((ch) => (
                  <tr key={ch.channel} className="hover:bg-slate-50/60">
                    <td className="py-3 pr-4">
                      <span className="rounded-md bg-violet-50 px-2.5 py-0.5 text-[12px] text-violet-600">
                        {ch.channel}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-[13.5px] font-medium tabular-nums text-slate-700">{ch.users}</td>
                    <td className="py-3 pr-4 text-[13.5px] tabular-nums text-slate-700">{ch.cardsRedeemed}</td>
                    <td className="py-3 pr-4 text-[13.5px] tabular-nums text-slate-700">{ch.paidOrders}</td>
                    <td className="py-3 text-[13.5px] font-medium tabular-nums text-emerald-600">
                      {formatPrice(ch.revenueCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Records Tabs */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-7">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab("cards")}
              className={`h-9 rounded-xl px-4 text-[13.5px] font-medium transition ${
                tab === "cards"
                  ? "bg-sky-500 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              最近卡密 ({cards.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("jobs")}
              className={`h-9 rounded-xl px-4 text-[13.5px] font-medium transition ${
                tab === "jobs"
                  ? "bg-sky-500 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              最近任务 ({jobs.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("users")}
              className={`h-9 rounded-xl px-4 text-[13.5px] font-medium transition ${
                tab === "users"
                  ? "bg-sky-500 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              用户 ({users.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("orders")}
              className={`h-9 rounded-xl px-4 text-[13.5px] font-medium transition ${
                tab === "orders"
                  ? "bg-sky-500 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              订单 ({orders.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("feedback")}
              className={`h-9 rounded-xl px-4 text-[13.5px] font-medium transition ${
                tab === "feedback"
                  ? "bg-sky-500 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              反馈建议 ({feedbacks.length})
              {stats && stats.feedbacksOpen > 0 && (
                <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-amber-400 align-middle" />
              )}
            </button>
          </div>

          {tab === "cards" && (
            <input
              value={cardSearch}
              onChange={(e) => setCardSearch(e.target.value)}
              placeholder="搜索卡密或备注…"
              className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-[13px] text-slate-700 placeholder:text-slate-400 outline-none focus:border-sky-400 focus:bg-white sm:w-64"
            />
          )}
          {tab === "users" && (
            <input
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="搜索用户名…"
              className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-[13px] text-slate-700 placeholder:text-slate-400 outline-none focus:border-sky-400 focus:bg-white sm:w-64"
            />
          )}
        </div>

        {tab === "cards" && (
          <div className="mt-4 max-h-[28rem] overflow-auto">
            {filteredCards.length === 0 ? (
              <p className="py-12 text-center text-[14px] text-slate-400">暂无卡密记录</p>
            ) : (
              <table className="w-full text-[13.5px]">
                <thead className="sticky top-0 bg-white text-left text-[12.5px] text-slate-400">
                  <tr>
                    <th className="py-2.5 pr-4 font-medium">卡密</th>
                    <th className="py-2.5 pr-4 font-medium">剩余 / 总点数</th>
                    <th className="py-2.5 pr-4 font-medium">状态</th>
                    <th className="py-2.5 pr-4 font-medium">渠道</th>
                    <th className="py-2.5 pr-4 font-medium">生成时间</th>
                    <th className="py-2.5 font-medium">备注</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCards.map((c) => {
                    const ratio =
                      c.totalPoints > 0 ? Math.round((c.points / c.totalPoints) * 100) : 0;
                    return (
                      <tr key={c.key} className="hover:bg-slate-50/60">
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[13px] text-slate-800">{c.key}</span>
                            <button
                              type="button"
                              onClick={() => copySingleKey(c.key)}
                              className="rounded px-2 py-0.5 text-[12px] text-slate-400 hover:bg-slate-100 hover:text-sky-600"
                            >
                              {copiedKey === c.key ? "已复制" : "复制"}
                            </button>
                          </div>
                        </td>
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-2.5">
                            <span className="w-16 text-[13px] font-medium tabular-nums text-slate-700">
                              {c.points} / {c.totalPoints}
                            </span>
                            <div className="hidden h-1.5 w-18 overflow-hidden rounded-full bg-slate-100 sm:block">
                              <div
                                className="h-full rounded-full bg-sky-400"
                                style={{ width: `${ratio}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="py-3 pr-4">
                          {c.status === "disabled" ? (
                            <span className="rounded-md bg-red-50 px-2.5 py-0.5 text-[12px] text-red-600">
                              已禁用
                            </span>
                          ) : c.status === "used" || c.points <= 0 ? (
                            <span className="rounded-md bg-slate-100 px-2.5 py-0.5 text-[12px] text-slate-500">
                              已兑换 / 用完
                            </span>
                          ) : (
                            <span className="rounded-md bg-sky-50 px-2.5 py-0.5 text-[12px] text-sky-700">
                              可兑换
                            </span>
                          )}
                        </td>
                        <td className="py-3 pr-4">
                          {c.channel ? (
                            <span className="rounded-md bg-violet-50 px-2.5 py-0.5 text-[12px] text-violet-600">
                              {c.channel}
                            </span>
                          ) : (
                            <span className="text-[13px] text-slate-300">—</span>
                          )}
                        </td>
                        <td className="py-3 pr-4 text-[13px] tabular-nums text-slate-400">
                          {fmtTime(c.createdAt)}
                        </td>
                        <td className="py-3 text-[13px] text-slate-500">{c.note || "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        {tab === "jobs" && (
          <div className="mt-4 max-h-[28rem] overflow-auto">
            {jobs.length === 0 ? (
              <p className="py-12 text-center text-[14px] text-slate-400">暂无任务记录</p>
            ) : (
              <table className="w-full text-[13.5px]">
                <thead className="sticky top-0 bg-white text-left text-[12.5px] text-slate-400">
                  <tr>
                    <th className="py-2.5 pr-4 font-medium">时间</th>
                    <th className="py-2.5 pr-4 font-medium">工具</th>
                    <th className="py-2.5 pr-4 font-medium">状态</th>
                    <th className="py-2.5 pr-4 font-medium">扣点</th>
                    <th className="py-2.5 font-medium">详情</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {jobs.map((j) => (
                    <tr key={j.id} className="hover:bg-slate-50/60">
                      <td className="py-3 pr-4 text-[13px] tabular-nums text-slate-400">
                        {fmtTime(j.createdAt)}
                      </td>
                      <td className="py-3 pr-4 text-[13.5px] font-medium text-slate-800">
                        {TOOL_NAME_MAP[j.tool] || j.tool}
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={`inline-flex rounded-md px-2.5 py-0.5 text-[12px] font-medium ${
                            j.status === "done"
                              ? "bg-emerald-50 text-emerald-700"
                              : j.status === "failed"
                                ? "bg-red-50 text-red-600"
                                : "bg-sky-50 text-sky-700"
                          }`}
                        >
                          {j.status === "done"
                            ? "完成"
                            : j.status === "failed"
                              ? "失败（已退点）"
                              : "进行中"}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-[13.5px] font-medium tabular-nums text-slate-700">
                        {j.cost}
                      </td>
                      <td className="py-3 text-[13px] text-slate-500">
                        {j.error || `${j.files} 个文件`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {tab === "users" && (
          <div className="mt-4 max-h-[28rem] overflow-auto">
            {filteredUsers.length === 0 ? (
              <p className="py-12 text-center text-[14px] text-slate-400">暂无用户</p>
            ) : (
              <table className="w-full text-[13.5px]">
                <thead className="sticky top-0 bg-white text-left text-[12.5px] text-slate-400">
                  <tr>
                    <th className="py-2.5 pr-4 font-medium">ID</th>
                    <th className="py-2.5 pr-4 font-medium">用户名</th>
                    <th className="py-2.5 pr-4 font-medium">剩余点数</th>
                    <th className="py-2.5 pr-4 font-medium">状态</th>
                    <th className="py-2.5 pr-4 font-medium">来源渠道</th>
                    <th className="py-2.5 font-medium">注册时间</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredUsers.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50/60">
                      <td className="py-3 pr-4 text-[13px] tabular-nums text-slate-400">{u.id}</td>
                      <td className="py-3 pr-4 text-[13.5px] font-medium text-slate-800">
                        {u.username}
                        {u.username.startsWith("guest_") && (
                          <span className="ml-1.5 rounded-md bg-sky-50 px-1.5 py-0.5 text-[11px] font-normal text-sky-600">临时</span>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-[13.5px] font-medium tabular-nums text-sky-700">{u.points}</td>
                      <td className="py-3 pr-4">
                        {u.status === "disabled" ? (
                          <span className="rounded-md bg-red-50 px-2.5 py-0.5 text-[12px] text-red-600">已禁用</span>
                        ) : (
                          <span className="rounded-md bg-emerald-50 px-2.5 py-0.5 text-[12px] text-emerald-700">正常</span>
                        )}
                      </td>
                      <td className="py-3 pr-4">
                        {u.channel ? (
                          <span className="rounded-md bg-violet-50 px-2.5 py-0.5 text-[12px] text-violet-600">
                            {u.channel}
                          </span>
                        ) : (
                          <span className="text-[13px] text-slate-300">直接注册</span>
                        )}
                      </td>
                      <td className="py-3 text-[13px] tabular-nums text-slate-400">{fmtTime(u.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {tab === "orders" && (
          <div className="mt-4 max-h-[28rem] overflow-auto">
            {orders.length === 0 ? (
              <p className="py-12 text-center text-[14px] text-slate-400">暂无订单</p>
            ) : (
              <table className="w-full text-[13.5px]">
                <thead className="sticky top-0 bg-white text-left text-[12.5px] text-slate-400">
                  <tr>
                    <th className="py-2.5 pr-4 font-medium">订单号</th>
                    <th className="py-2.5 pr-4 font-medium">用户 ID</th>
                    <th className="py-2.5 pr-4 font-medium">点数 / 金额</th>
                    <th className="py-2.5 pr-4 font-medium">状态</th>
                    <th className="py-2.5 pr-4 font-medium">渠道</th>
                    <th className="py-2.5 font-medium">下单时间</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orders.map((o) => (
                    <tr key={o.orderNo} className="hover:bg-slate-50/60">
                      <td className="py-3 pr-4 font-mono text-[13px] text-slate-800">{o.orderNo}</td>
                      <td className="py-3 pr-4 text-[13px] tabular-nums text-slate-500">{o.userId}</td>
                      <td className="py-3 pr-4 text-[13.5px] tabular-nums text-slate-700">
                        {o.points} 点 · {formatPrice(o.amountCents)}
                      </td>
                      <td className="py-3 pr-4">
                        {o.status === "paid" ? (
                          <span className="rounded-md bg-emerald-50 px-2.5 py-0.5 text-[12px] text-emerald-700">已支付</span>
                        ) : o.status === "pending" ? (
                          <span className="rounded-md bg-sky-50 px-2.5 py-0.5 text-[12px] text-sky-700">待支付</span>
                        ) : (
                          <span className="rounded-md bg-slate-100 px-2.5 py-0.5 text-[12px] text-slate-500">已过期</span>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-[13px] text-slate-500">{o.provider}</td>
                      <td className="py-3 text-[13px] tabular-nums text-slate-400">{fmtTime(o.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
        {tab === "feedback" && (
          <>
            <div className="mt-4 max-h-[28rem] overflow-auto">
              {feedbacks.length === 0 ? (
                <p className="py-12 text-center text-[14px] text-slate-400">暂无反馈</p>
              ) : (
                <table className="w-full text-[13.5px]">
                  <thead className="sticky top-0 bg-white text-left text-[12.5px] text-slate-400">
                    <tr>
                      <th className="py-2.5 pr-4 font-medium">时间</th>
                      <th className="py-2.5 pr-4 font-medium">类型</th>
                      <th className="py-2.5 pr-4 font-medium">用户</th>
                      <th className="py-2.5 pr-4 font-medium">内容</th>
                      <th className="py-2.5 pr-4 font-medium">状态</th>
                      <th className="py-2.5 pr-4 font-medium">补偿</th>
                      <th className="py-2.5 font-medium">操作</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {feedbacks.map((f) => {
                      const badge = FEEDBACK_STATUS[f.status];
                      return (
                        <tr key={f.id} className="hover:bg-slate-50/60">
                          <td className="py-3 pr-4 text-[13px] tabular-nums text-slate-400">
                            {fmtTime(f.createdAt)}
                          </td>
                          <td className="py-3 pr-4">
                            <span
                              className={`rounded-md px-2.5 py-0.5 text-[12px] font-medium ${
                                f.type === "bug" ? "bg-red-50 text-red-600" : "bg-violet-50 text-violet-600"
                              }`}
                            >
                              {f.type === "bug" ? "问题" : "建议"}
                            </span>
                          </td>
                          <td className="py-3 pr-4 text-[13px] text-slate-600">
                            <span className="block max-w-28 truncate" title={f.username}>
                              {f.username}
                            </span>
                          </td>
                          <td className="py-3 pr-4 text-[13px] text-slate-600">
                            <span
                              className="block max-w-72 truncate"
                              title={f.tool ? `【${TOOL_NAME_MAP[f.tool] || f.tool}】${f.content}` : f.content}
                            >
                              {f.tool && (
                                <span className="mr-1.5 text-slate-400">[{TOOL_NAME_MAP[f.tool] || f.tool}]</span>
                              )}
                              {f.content}
                            </span>
                          </td>
                          <td className="py-3 pr-4">
                            <span className={`rounded-md px-2.5 py-0.5 text-[12px] ${badge.cls}`}>
                              {badge.label}
                            </span>
                          </td>
                          <td className="py-3 pr-4 text-[13px] tabular-nums">
                            {f.compensationPoints > 0 ? (
                              <span className="font-medium text-emerald-600">+{f.compensationPoints} 点</span>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                          <td className="py-3">
                            <button
                              type="button"
                              onClick={() => openFeedback(f)}
                              className="rounded-lg border border-slate-200 px-3 py-1.5 text-[12.5px] font-medium text-slate-600 transition hover:border-sky-300 hover:text-sky-700"
                            >
                              处理
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            {fbActiveId && (() => {
              const f = feedbacks.find((x) => x.id === fbActiveId);
              if (!f) return null;
              return (
                <div className="mt-4 rounded-2xl border border-sky-200/80 bg-sky-50/40 p-5">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-[13.5px] font-medium text-slate-800">
                      处理反馈 #{f.id} · 用户「{f.username}」
                      {f.tool && (
                        <span className="ml-2 rounded-md bg-slate-100 px-2 py-0.5 text-[12px] font-normal text-slate-500">
                          {TOOL_NAME_MAP[f.tool] || f.tool}
                        </span>
                      )}
                    </p>
                    <button
                      type="button"
                      onClick={() => setFbActiveId(null)}
                      className="rounded-lg px-2 py-1 text-[12.5px] text-slate-400 transition hover:text-slate-600"
                    >
                      收起
                    </button>
                  </div>
                  <p className="mt-2.5 whitespace-pre-wrap rounded-xl bg-white px-4 py-3 text-[13px] leading-[1.7] text-slate-700">
                    {f.content}
                  </p>
                  {f.contact && (
                    <p className="mt-2 text-[12.5px] text-slate-500">联系方式：{f.contact}</p>
                  )}

                  <div className="mt-4 grid gap-4 lg:grid-cols-5">
                    <div className="lg:col-span-3">
                      <div className="flex items-center gap-3">
                        <span className="text-[13px] text-slate-500">状态</span>
                        <div className="flex flex-wrap gap-1.5">
                          {(Object.keys(FEEDBACK_STATUS) as FeedbackRow["status"][]).map((s) => (
                            <button
                              key={s}
                              type="button"
                              onClick={() => setFbStatus(s)}
                              className={`h-8 rounded-lg px-3 text-[12.5px] font-medium transition ${
                                fbStatus === s
                                  ? "bg-sky-500 text-white"
                                  : "bg-white text-slate-500 ring-1 ring-slate-200 hover:text-slate-700"
                              }`}
                            >
                              {FEEDBACK_STATUS[s].label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <textarea
                        value={fbReply}
                        onChange={(e) => setFbReply(e.target.value.slice(0, 500))}
                        rows={3}
                        placeholder="回复用户（会展示在对方的反馈列表里），留空则仅更新状态"
                        className="mt-3 w-full resize-none rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-[13.5px] leading-[1.7] text-slate-800 placeholder:text-slate-400 outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-500/15"
                      />
                    </div>
                    <div className="lg:col-span-2">
                      <span className="text-[13px] text-slate-500">问题补偿点数</span>
                      {f.compensationPoints > 0 ? (
                        <p className="mt-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[13px] font-medium text-emerald-700">
                          已补偿 {f.compensationPoints} 点（每条反馈仅可补偿一次）
                        </p>
                      ) : (
                        <>
                          <div className="mt-2 flex gap-2">
                            <input
                              type="number"
                              value={fbPoints}
                              min={1}
                              max={10000}
                              onChange={(e) => setFbPoints(e.target.value)}
                              placeholder="如 2"
                              className="h-10 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3.5 text-[14px] tabular-nums outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-500/15"
                            />
                            <button
                              type="button"
                              onClick={() => feedbackAction("compensate")}
                              disabled={fbBusy || !(Number(fbPoints) >= 1)}
                              className="h-10 shrink-0 rounded-xl bg-emerald-600 px-4 text-[13px] font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-45"
                            >
                              补偿
                            </button>
                          </div>
                          <p className="mt-1.5 text-[12px] text-slate-400">
                            点数直接发到用户账户并记入流水，补偿后该条反馈不可重复补偿
                          </p>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => feedbackAction("reply")}
                      disabled={fbBusy}
                      className="h-9.5 rounded-xl bg-sky-500 px-5 text-[13.5px] font-semibold text-white transition hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {fbBusy ? "处理中…" : "保存"}
                    </button>
                    {fbMsg && (
                      <span className={`text-[13px] font-medium ${fbMsg.ok ? "text-emerald-600" : "text-red-600"}`}>
                        {fbMsg.text}
                      </span>
                    )}
                  </div>
                </div>
              );
            })()}
          </>
        )}
      </section>
    </div>
  );
}
