"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ONLINE_PURCHASE_ENABLED } from "@/lib/pricing";
import PasswordInput from "./PasswordInput";

type UserInfo = { id: number; username: string; points: number; role: "user" | "admin"; hasPassword?: boolean; isGuest?: boolean; isTrial?: boolean };

const EMAIL_SUFFIXES = [
  "@qq.com",
  "@163.com",
  "@126.com",
  "@foxmail.com",
  "@gmail.com",
  "@outlook.com",
  "@hotmail.com",
  "@sina.com",
  "@sohu.com",
  "@139.com",
];

export default function UserStatus() {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [signupBonus, setSignupBonus] = useState(2);
  const [taskBonus, setTaskBonus] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mode, setMode] = useState<"code" | "password">("code");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [suffixOpen, setSuffixOpen] = useState(false);
  const [suffixIndex, setSuffixIndex] = useState(0);
  const [emailSending, setEmailSending] = useState(false);
  const [emailCooldown, setEmailCooldown] = useState(0);
  const [emailHint, setEmailHint] = useState("");
  const [oldPwd, setOldPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [pwdMsg, setPwdMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pwdBusy, setPwdBusy] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [ledger, setLedger] = useState<{ delta: number; balanceAfter: number; reason: string; createdAt: number }[] | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const REASON_LABELS: Record<string, string> = {
    signup: "注册赠送",
    task_bonus: "首次任务奖励",
    redeem: "卡密兑换",
    spend: "工具消费",
    unlock: "解锁结果",
    refund: "失败退回",
    purchase: "在线购买",
    first_purchase_bonus: "首充加送",
    compensation: "反馈补偿",
  };

  const openLedger = useCallback(async () => {
    setLedgerOpen(true);
    setLedger(null);
    try {
      const r = await fetch("/api/auth/ledger");
      const d = (await r.json()) as { entries?: { delta: number; balanceAfter: number; reason: string; createdAt: number }[] };
      setLedger(d.entries ?? []);
    } catch {
      setLedger([]);
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/auth/me");
      const d = (await r.json()) as { user: UserInfo | null; signupBonus?: number; taskBonus?: number };
      setUser(d.user);
      if (typeof d.signupBonus === "number") setSignupBonus(d.signupBonus);
      if (typeof d.taskBonus === "number") setTaskBonus(d.taskBonus);
    } catch {
      // 忽略网络错误
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    refresh();
    const h = () => refresh();
    const openLogin = () => {
      setMode("code");
      setPanelOpen(true);
    };
    window.addEventListener("tb:refresh", h);
    window.addEventListener("tb:focus-login", openLogin);
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setPanelOpen(false);
        setMenuOpen(false);
        setSettingsOpen(false);
        setLedgerOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => {
      window.removeEventListener("tb:refresh", h);
      window.removeEventListener("tb:focus-login", openLogin);
      document.removeEventListener("mousedown", onDocClick);
    };
  }, [refresh]);

  useEffect(() => {
    if (emailCooldown <= 0) return;
    const t = setTimeout(() => setEmailCooldown((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [emailCooldown]);

  const atIdx = email.lastIndexOf("@");
  const emailLocal = atIdx === -1 ? email : email.slice(0, atIdx);
  const suffixTyped = atIdx === -1 ? "" : email.slice(atIdx + 1).trim().toLowerCase();
  const suffixOptions = EMAIL_SUFFIXES.filter(
    (s) => s.startsWith("@" + suffixTyped) && s !== "@" + suffixTyped
  );

  useEffect(() => {
    setSuffixIndex(0);
  }, [email]);

  function pickSuffix(suffix: string) {
    setEmail(emailLocal + suffix);
    setSuffixOpen(false);
    if (err) setErr("");
  }

  async function sendCode() {
    if (emailSending || emailCooldown > 0) return;
    const e = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) {
      setEmailHint("请先输入正确的邮箱地址");
      return;
    }
    setEmailSending(true);
    setEmailHint("");
    try {
      const r = await fetch("/api/auth/email/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: e }),
      });
      const d = (await r.json()) as { ok?: boolean; devCode?: string; retryAfter?: number; error?: string };
      if (!r.ok || !d.ok) {
        setEmailHint(d.error || "发送失败，请稍后再试");
        if (typeof d.retryAfter === "number") setEmailCooldown(d.retryAfter);
        return;
      }
      setEmailCooldown(d.retryAfter ?? 60);
      if (d.devCode) {
        setEmailHint(`测试渠道：验证码 ${d.devCode}`);
        setEmailCode(d.devCode);
      } else {
        setEmailHint("验证码已发送，请到邮箱查收（注意垃圾邮件文件夹），5 分钟内有效");
      }
    } catch {
      setEmailHint("网络异常，请重试");
    } finally {
      setEmailSending(false);
    }
  }

  function loginHeaders() {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (user?.isTrial) {
      if (!window.confirm("将本次试用近 24 小时的免费任务和预览转入登录的个人账号？取消将保留当前试用状态。")) return null;
      headers["X-Transfer-Trial"] = "yes";
    }
    return headers;
  }

  async function submitCodeLogin() {
    if (busy) return;
    setBusy(true);
    setErr("");
    try {
      const headers = loginHeaders();
      if (!headers) return;
      const r = await fetch("/api/auth/email", {
        method: "POST",
        headers,
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          code: emailCode.trim(),
          ref: new URLSearchParams(window.location.search).get("ref") ?? undefined,
        }),
      });
      const d = (await r.json()) as { user?: UserInfo; created?: boolean; error?: string };
      if (!r.ok || !d.user) {
        setErr(d.error || "登录失败");
        return;
      }
      setUser(d.user);
      setEmailCode("");
      setEmail("");
      setPanelOpen(false);
      window.dispatchEvent(new Event("tb:refresh"));
    } catch {
      setErr("网络异常，请重试");
    } finally {
      setBusy(false);
    }
  }

  async function submitPasswordLogin() {
    if (busy) return;
    setBusy(true);
    setErr("");
    try {
      const headers = loginHeaders();
      if (!headers) return;
      const r = await fetch("/api/auth/login", {
        method: "POST",
        headers,
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const d = (await r.json()) as { user?: UserInfo; error?: string };
      if (!r.ok || !d.user) {
        setErr(d.error || "登录失败");
        return;
      }
      setUser(d.user);
      setPassword("");
      setPanelOpen(false);
      window.dispatchEvent(new Event("tb:refresh"));
    } catch {
      setErr("网络异常，请重试");
    } finally {
      setBusy(false);
    }
  }

  async function savePassword() {
    if (pwdBusy) return;
    if (newPwd.length < 6 || newPwd.length > 64) {
      setPwdMsg({ ok: false, text: "密码长度需在 6~64 位之间" });
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdMsg({ ok: false, text: "两次输入的密码不一致" });
      return;
    }
    setPwdBusy(true);
    setPwdMsg(null);
    try {
      const r = await fetch("/api/auth/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ oldPassword: oldPwd, password: newPwd }),
      });
      const d = (await r.json()) as { ok?: boolean; error?: string };
      if (!r.ok || !d.ok) {
        setPwdMsg({ ok: false, text: d.error || "保存失败" });
        return;
      }
      setPwdMsg({ ok: true, text: "密码已保存，下次可用账号密码登录" });
      setOldPwd("");
      setNewPwd("");
      setConfirmPwd("");
      window.dispatchEvent(new Event("tb:refresh"));
    } catch {
      setPwdMsg({ ok: false, text: "网络异常，请重试" });
    } finally {
      setPwdBusy(false);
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

  if (!user || user.isTrial) {
    return (
      <div ref={wrapRef} className="relative flex items-center gap-2">
        <Link
          href="/tasks"
          className="hidden h-10 items-center rounded-xl px-3 text-[13px] font-medium text-slate-600 hover:bg-slate-100 sm:flex"
        >
          任务中心
        </Link>
        <Link
          href="/recharge"
          className="flex h-10 items-center gap-2 rounded-xl border border-sky-200/80 bg-sky-50 px-3.5 text-sky-900 transition hover:border-sky-400"
        >
          <span className="h-2 w-2 rounded-full bg-sky-500" />
          <span className="text-[13px] text-sky-700">{ONLINE_PURCHASE_ENABLED ? "充值 / 卡密兑换" : "卡密兑换"}</span>
          <span className="hidden rounded-md bg-sky-500 px-1.5 py-0.5 text-[11.5px] font-medium text-white sm:inline">{user?.isTrial ? "试用中" : "免注册"}</span>
        </Link>
        <button
          onClick={() => {
            setPanelOpen((v) => !v);
            setErr("");
          }}
          className="flex h-10 items-center gap-2 rounded-xl bg-sky-500 px-4.5 text-[13.5px] font-medium text-white transition hover:bg-sky-600"
        >
          登录 / 注册
        </button>
        <span className="hidden text-[12.5px] text-slate-400 lg:inline">邮箱验证码登录送 {signupBonus} 点</span>

        {panelOpen && (
          <div className="absolute right-0 top-full z-40 mt-2 w-80 rounded-2xl border border-slate-200 bg-white p-5 shadow-lg">
            <div className="mb-4 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
              {(["code", "password"] as const).map((m) => (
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
                  {m === "code" ? "验证码登录" : "密码登录"}
                </button>
              ))}
            </div>

            {mode === "code" ? (
              <>
                <p className="mb-3 rounded-lg bg-sky-50 px-3 py-2 text-[12.5px] text-sky-700">
                  未注册的邮箱验证通过后自动创建账号，立即送 <b className="tabular-nums">{signupBonus}</b> 点
                  {taskBonus > 0 && (
                    <>
                      ，首次扣点任务成功再送 <b className="tabular-nums">{taskBonus}</b> 点（不含预览解锁）
                    </>
                  )}
                </p>
                <div className="block text-[13px]">
                  <span className="mb-1.5 block text-slate-500">邮箱地址</span>
                  <div className="relative">
                    <input
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setSuffixOpen(true);
                        if (err) setErr("");
                      }}
                      onFocus={() => setSuffixOpen(true)}
                      onBlur={() => setSuffixOpen(false)}
                      onKeyDown={(e) => {
                        if (suffixOpen && suffixOptions.length > 0) {
                          if (e.key === "ArrowDown") {
                            e.preventDefault();
                            setSuffixIndex((i) => (i + 1) % suffixOptions.length);
                            return;
                          }
                          if (e.key === "ArrowUp") {
                            e.preventDefault();
                            setSuffixIndex((i) => (i - 1 + suffixOptions.length) % suffixOptions.length);
                            return;
                          }
                          if (e.key === "Enter") {
                            e.preventDefault();
                            pickSuffix(suffixOptions[suffixIndex % suffixOptions.length]);
                            return;
                          }
                        }
                        if (e.key === "Escape") setSuffixOpen(false);
                      }}
                      type="email"
                      autoComplete="email"
                      placeholder="如 you@qq.com"
                      className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-[14px] outline-none focus:border-sky-400 focus:bg-white focus:ring-2 focus:ring-sky-500/15"
                    />
                    {suffixOpen && !/\s/.test(email) && emailLocal.length > 0 && suffixOptions.length > 0 && (
                      <div
                        onMouseDown={(e) => e.preventDefault()}
                        className="absolute left-0 right-0 top-full z-10 mt-1 max-h-52 overflow-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
                      >
                        {suffixOptions.map((s, i) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => pickSuffix(s)}
                            onMouseEnter={() => setSuffixIndex(i)}
                            className={`flex w-full items-center px-3.5 py-2 text-left text-[13px] transition ${
                              i === suffixIndex ? "bg-sky-50 text-sky-700" : "text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            <span className="truncate">{emailLocal}</span>
                            <span className="shrink-0 font-medium">{s}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <label className="mt-3 block text-[13px]">
                  <span className="mb-1.5 block text-slate-500">验证码</span>
                  <div className="flex gap-2">
                    <input
                      value={emailCode}
                      onChange={(e) => {
                        setEmailCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                        if (err) setErr("");
                      }}
                      inputMode="numeric"
                      onKeyDown={(e) => e.key === "Enter" && submitCodeLogin()}
                      autoComplete="one-time-code"
                      placeholder="6 位验证码"
                      className="h-10 min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-[14px] tabular-nums outline-none focus:border-sky-400 focus:bg-white focus:ring-2 focus:ring-sky-500/15"
                    />
                    <button
                      type="button"
                      onClick={sendCode}
                      disabled={emailSending || emailCooldown > 0}
                      className="h-10 shrink-0 rounded-xl border border-sky-200 bg-sky-50 px-3 text-[13px] font-medium text-sky-700 transition hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {emailCooldown > 0 ? `${emailCooldown}s` : emailSending ? "发送中…" : "获取验证码"}
                    </button>
                  </div>
                </label>
                {emailHint && <p className="mt-2 text-[12.5px] text-slate-400">{emailHint}</p>}
                <button
                  onClick={submitCodeLogin}
                  disabled={busy || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim()) || emailCode.length !== 6}
                  className="mt-4 h-10 w-full rounded-xl bg-sky-500 text-[14px] font-semibold text-white transition hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {busy ? "请稍候…" : "登录 / 注册"}
                </button>
                <p className="mt-2.5 text-[11.5px] leading-[1.6] text-slate-400">
                  邮箱仅用于账号身份识别与关键通知，不会用于营销或提供给第三方。
                </p>
              </>
            ) : (
              <>
                <p className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-[12.5px] text-slate-500">
                  已设置密码的账号可用密码登录；验证码注册的账号请在右上角菜单「账号设置」中设置密码
                </p>
                <label className="block text-[13px]">
                  <span className="mb-1.5 block text-slate-500">用户名</span>
                  <input
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      if (err) setErr("");
                    }}
                    autoComplete="username"
                    placeholder="用户名或注册邮箱"
                    className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-[14px] outline-none focus:border-sky-400 focus:bg-white focus:ring-2 focus:ring-sky-500/15"
                  />
                </label>
                <div className="mt-3 block text-[13px]">
                  <span className="mb-1.5 block text-slate-500">密码</span>
                  <PasswordInput
                    aria-label="登录密码"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (err) setErr("");
                    }}
                    onKeyDown={(e) => e.key === "Enter" && submitPasswordLogin()}
                    autoComplete="current-password"
                    placeholder="输入密码"
                    className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-[14px] outline-none focus:border-sky-400 focus:bg-white focus:ring-2 focus:ring-sky-500/15"
                  />
                </div>
                <button
                  onClick={submitPasswordLogin}
                  disabled={busy || !username.trim() || !password}
                  className="mt-4 h-10 w-full rounded-xl bg-sky-500 text-[14px] font-semibold text-white transition hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {busy ? "请稍候…" : "登录"}
                </button>
              </>
            )}
            {err && <p className="mt-2.5 text-[13px] text-red-500">{err}</p>}
          </div>
        )}
      </div>
    );
  }

  return (
    <div ref={wrapRef} className="relative flex items-center gap-2.5">
      <Link
        href="/tasks"
        className="hidden h-10 items-center rounded-xl px-3 text-[13px] font-medium text-slate-600 hover:bg-slate-100 sm:flex"
      >
        任务中心
      </Link>
      {user.role !== "admin" && (
        <Link
          href="/recharge"
          title="兑换卡密"
          className="flex h-10 items-center gap-2 rounded-xl border border-sky-200/80 bg-sky-50 px-3.5 text-sky-900 transition hover:border-sky-400"
        >
          <span className="h-2 w-2 rounded-full bg-sky-500" />
          <span className="text-[13px] text-sky-700">剩余</span>
          <span className="text-[15px] font-bold tabular-nums text-sky-700">{user.points}</span>
          <span className="text-[13px] text-sky-600/75">点</span>
          <span className="ml-0.5 rounded-md bg-sky-500 px-1.5 py-0.5 text-[11.5px] font-medium text-white">
            {ONLINE_PURCHASE_ENABLED ? "充值" : "兑换"}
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
        {user.isGuest && (
          <span className="hidden rounded-md bg-sky-100 px-1.5 py-0.5 text-[11px] font-medium text-sky-600 sm:inline">
            临时
          </span>
        )}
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
          <button
            onClick={() => {
              setMenuOpen(false);
              void openLedger();
            }}
            className="block w-full rounded-xl px-3.5 py-2.5 text-left text-[13.5px] text-slate-700 transition hover:bg-slate-50"
          >
            点数明细
          </button>
          <Link
            href="/tasks"
            onClick={() => setMenuOpen(false)}
            className="block rounded-xl px-3.5 py-2.5 text-[13.5px] text-slate-700 transition hover:bg-slate-50"
          >
            任务中心
          </Link>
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
            onClick={() => {
              setMenuOpen(false);
              setSettingsOpen(true);
              setPwdMsg(null);
            }}
            className="block w-full rounded-xl px-3.5 py-2.5 text-left text-[13.5px] text-slate-700 transition hover:bg-slate-50"
          >
            账号设置
          </button>
          <button
            onClick={logout}
            className="block w-full rounded-xl px-3.5 py-2.5 text-left text-[13.5px] text-slate-700 transition hover:bg-slate-50"
          >
            退出登录
          </button>
        </div>
      )}

      {settingsOpen && (
        <div className="absolute right-0 top-full z-40 mt-2 w-80 rounded-2xl border border-slate-200 bg-white p-5 shadow-lg">
          <p className="mb-4 text-[13px] text-slate-500">
            当前账号 <b className="text-slate-700">{user.username}</b>
            {user.isGuest && (
              <span className="ml-1.5 rounded-md bg-sky-50 px-2 py-0.5 text-[11.5px] text-sky-700">临时账号</span>
            )}
            {!user.hasPassword && (
              <span className="ml-1.5 rounded-md bg-sky-50 px-2 py-0.5 text-[11.5px] text-sky-700">未设置密码</span>
            )}
          </p>
          {user.isGuest && (
            <p className="mb-4 rounded-lg bg-sky-50 px-3 py-2 text-[12.5px] leading-[1.6] text-sky-700">
              临时账号无需注册，本浏览器内直接可用；换设备或清除缓存后，重新输入兑换时的卡密即可找回点数。也可在下方设置密码长期保存账号。
            </p>
          )}
          {user.hasPassword && (
            <div className="block text-[13px]">
              <span className="mb-1.5 block text-slate-500">旧密码</span>
              <PasswordInput
                aria-label="旧密码"
                value={oldPwd}
                onChange={(e) => setOldPwd(e.target.value)}
                autoComplete="current-password"
                placeholder="输入当前密码"
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-[14px] outline-none focus:border-sky-400 focus:bg-white focus:ring-2 focus:ring-sky-500/15"
              />
            </div>
          )}
          <div className={`block text-[13px] ${user.hasPassword ? "mt-3" : ""}`}>
            <span className="mb-1.5 block text-slate-500">新密码</span>
            <PasswordInput
              aria-label="新密码"
              value={newPwd}
              onChange={(e) => {
                setNewPwd(e.target.value);
                if (pwdMsg && !pwdMsg.ok) setPwdMsg(null);
              }}
              autoComplete="new-password"
              placeholder="至少 6 位，设置后可用账号密码登录"
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-[14px] outline-none focus:border-sky-400 focus:bg-white focus:ring-2 focus:ring-sky-500/15"
            />
          </div>
          <div className="mt-3 block text-[13px]">
            <span className="mb-1.5 block text-slate-500">确认新密码</span>
            <PasswordInput
              aria-label="确认新密码"
              value={confirmPwd}
              onChange={(e) => setConfirmPwd(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && savePassword()}
              autoComplete="new-password"
              placeholder="再次输入新密码"
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-[14px] outline-none focus:border-sky-400 focus:bg-white focus:ring-2 focus:ring-sky-500/15"
            />
          </div>
          <button
            onClick={savePassword}
            disabled={pwdBusy || !newPwd || newPwd !== confirmPwd || (user.hasPassword && !oldPwd)}
            className="mt-4 h-10 w-full rounded-xl bg-sky-500 text-[14px] font-semibold text-white transition hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {pwdBusy ? "保存中…" : "保存密码"}
          </button>
          {pwdMsg && (
            <p className={`mt-2.5 text-[13px] ${pwdMsg.ok ? "text-emerald-600" : "text-red-500"}`}>{pwdMsg.text}</p>
          )}
        </div>
      )}

      {ledgerOpen && (
        <div className="absolute right-0 top-full z-40 mt-2 w-80 rounded-2xl border border-slate-200 bg-white p-5 shadow-lg">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-[13px] font-medium text-slate-700">点数明细</p>
            <button onClick={() => setLedgerOpen(false)} className="text-[12px] text-slate-400 hover:text-slate-600">
              关闭
            </button>
          </div>
          <p className="mb-3 text-[12px] leading-[1.5] text-slate-400">
            最近 30 笔点数变动，当前余额 <b className="tabular-nums text-slate-600">{user.points}</b> 点
          </p>
          {ledger === null ? (
            <p className="py-4 text-center text-[12.5px] text-slate-400">加载中…</p>
          ) : ledger.length === 0 ? (
            <p className="py-4 text-center text-[12.5px] text-slate-400">还没有点数变动记录</p>
          ) : (
            <ul className="max-h-72 space-y-2 overflow-auto pr-1">
              {ledger.map((e, i) => (
                <li key={i} className="flex items-center justify-between gap-2 rounded-xl bg-slate-50/80 px-3 py-2">
                  <div className="min-w-0">
                    <p className="text-[12.5px] text-slate-700">{REASON_LABELS[e.reason] ?? e.reason}</p>
                    <p className="text-[11px] tabular-nums text-slate-400">
                      {new Date(e.createdAt).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })}
                      {" · 余额 "}
                      {e.balanceAfter}
                    </p>
                  </div>
                  <span className={`shrink-0 text-[13px] font-semibold tabular-nums ${e.delta >= 0 ? "text-emerald-600" : "text-red-500"}`}>
                    {e.delta >= 0 ? "+" : ""}
                    {e.delta}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
