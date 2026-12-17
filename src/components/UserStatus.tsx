"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";

type UserInfo = { id: number; username: string; points: number; role?: "user" | "admin" };

export default function UserStatus() {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [signupBonus, setSignupBonus] = useState(5);
  const [loaded, setLoaded] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/auth/me");
      const d = (await r.json()) as { user: UserInfo | null; signupBonus?: number };
      setUser(d.user);
      if (typeof d.signupBonus === "number") setSignupBonus(d.signupBonus);
    } catch {
      // 忽略网络错误
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    refresh();
    const h = () => refresh();
    const openLogin = () => {
      setMode("login");
      setPanelOpen(true);
    };
    window.addEventListener("tb:refresh", h);
    window.addEventListener("tb:focus-login", openLogin);
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setPanelOpen(false);
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => {
      window.removeEventListener("tb:refresh", h);
      window.removeEventListener("tb:focus-login", openLogin);
      document.removeEventListener("mousedown", onDocClick);
    };
  }, [refresh]);

  async function submit() {
    if (busy) return;
    setBusy(true);
    setErr("");
    try {
      const r = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const d = (await r.json()) as { user?: UserInfo; error?: string };
      if (!r.ok || !d.user) {
        setErr(d.error || "操作失败");
      } else {
        setUser(d.user);
        setPassword("");
        setPanelOpen(false);
        window.dispatchEvent(new Event("tb:refresh"));
      }
    } catch {
      setErr("网络异常，请重试");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setMenuOpen(false);
    window.dispatchEvent(new Event("tb:refresh"));
  }

  if (!loaded) {
    return <div className="h-10 w-40 animate-pulse rounded-xl bg-slate-100" />;
  }

  if (!user) {
    return (
      <div ref={wrapRef} className="relative flex items-center gap-2">
        <button
          onClick={() => {
            setPanelOpen((v) => !v);
            setErr("");
          }}
          className="flex h-10 items-center gap-2 rounded-xl bg-sky-500 px-4.5 text-[13.5px] font-medium text-white transition hover:bg-sky-600"
        >
          登录 / 注册
        </button>
        <span className="hidden text-[12.5px] text-slate-400 lg:inline">注册送 {signupBonus} 点</span>

        {panelOpen && (
          <div className="absolute right-0 top-full z-40 mt-2 w-80 rounded-2xl border border-slate-200 bg-white p-5 shadow-lg">
            <div className="mb-4 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
              {(["login", "register"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setMode(m);
                    setErr("");
                  }}
                  className={`h-8.5 rounded-lg text-[13.5px] font-medium transition ${
                    mode === m ? "bg-white text-sky-700 shadow-sm" : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  {m === "login" ? "登录" : "注册"}
                </button>
              ))}
            </div>
            {mode === "register" && (
              <p className="mb-3 rounded-lg bg-sky-50 px-3 py-2 text-[12.5px] text-sky-700">
                新用户注册即送 <b className="tabular-nums">{signupBonus}</b> 点，可直接体验工具
              </p>
            )}
            <label className="block text-[13px]">
              <span className="mb-1.5 block text-slate-500">用户名</span>
              <input
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  if (err) setErr("");
                }}
                autoComplete="username"
                placeholder="2~20 位，中文/字母/数字/下划线"
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-[14px] outline-none focus:border-sky-400 focus:bg-white focus:ring-2 focus:ring-sky-500/15"
              />
            </label>
            <label className="mt-3 block text-[13px]">
              <span className="mb-1.5 block text-slate-500">密码</span>
              <input
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (err) setErr("");
                }}
                onKeyDown={(e) => e.key === "Enter" && submit()}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                placeholder={mode === "login" ? "输入密码" : "至少 6 位"}
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-[14px] outline-none focus:border-sky-400 focus:bg-white focus:ring-2 focus:ring-sky-500/15"
              />
            </label>
            <button
              onClick={submit}
              disabled={busy || !username.trim() || !password}
              className="mt-4 h-10 w-full rounded-xl bg-sky-500 text-[14px] font-semibold text-white transition hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {busy ? "请稍候…" : mode === "login" ? "登录" : "注册并登录"}
            </button>
            {err && <p className="mt-2.5 text-[13px] text-red-500">{err}</p>}
          </div>
        )}
      </div>
    );
  }

  return (
    <div ref={wrapRef} className="relative flex items-center gap-2.5">
      {user.role !== "admin" && (
        <Link
          href="/recharge"
          title="充值或兑换卡密"
          className="flex h-10 items-center gap-2 rounded-xl border border-sky-200/80 bg-sky-50 px-3.5 text-sky-900 transition hover:border-sky-400"
        >
          <span className="h-2 w-2 rounded-full bg-sky-500" />
          <span className="text-[13px] text-sky-700">剩余</span>
          <span className="text-[15px] font-bold tabular-nums text-sky-700">{user.points}</span>
          <span className="text-[13px] text-sky-600/75">点</span>
          <span className="ml-0.5 rounded-md bg-sky-500 px-1.5 py-0.5 text-[11.5px] font-medium text-white">
            充值
          </span>
        </Link>
      )}

      <button
        onClick={() => setMenuOpen((v) => !v)}
        className="flex h-10 items-center gap-1.5 rounded-xl px-3 text-[13.5px] font-medium text-slate-600 transition hover:bg-slate-100"
      >
        <span
          className={`flex h-6.5 w-6.5 items-center justify-center rounded-full text-[12px] font-bold ${
            user.role === "admin" ? "bg-amber-100 text-amber-600" : "bg-slate-200 text-slate-600"
          }`}
        >
          {user.username.slice(0, 1).toUpperCase()}
        </span>
        <span className="hidden max-w-24 truncate sm:inline">{user.username}</span>
        {user.role === "admin" && (
          <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-600">
            管理员
          </span>
        )}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-3.5 w-3.5 text-slate-400">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {menuOpen && (
        <div className="absolute right-0 top-full z-40 mt-2 w-52 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-lg">
          {user.role !== "admin" && (
            <Link
              href="/recharge"
              onClick={() => setMenuOpen(false)}
              className="block rounded-xl px-3.5 py-2.5 text-[13.5px] text-slate-700 transition hover:bg-slate-50"
            >
              充值 / 兑换卡密
            </Link>
          )}
          {user.role === "admin" && (
            <Link
              href="/admin"
              onClick={() => setMenuOpen(false)}
              className="block rounded-xl px-3.5 py-2.5 text-[13.5px] font-medium text-sky-700 transition hover:bg-sky-50"
            >
              管理后台
            </Link>
          )}
          <button
            onClick={logout}
            className="block w-full rounded-xl px-3.5 py-2.5 text-left text-[13.5px] text-slate-700 transition hover:bg-slate-50"
          >
            退出登录
          </button>
        </div>
      )}
    </div>
  );
}
