"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { formatPrice, getTool, ONLINE_PURCHASE_ENABLED, POINTS_PACKAGES } from "@/lib/pricing";

type UserInfo = { id: number; username: string; points: number };

type OrderRow = {
  orderNo: string;
  points: number;
  amountCents: number;
  status: "pending" | "paid" | "expired";
  provider: string;
  createdAt: number;
};

function fmtTime(ts: number): string {
  return new Date(ts).toLocaleString("zh-CN", { hour12: false });
}

export default function RechargeClient({
  signupBonus,
  firstRechargeBonus,
  xianyuKeyword,
}: {
  signupBonus: number;
  firstRechargeBonus: number;
  xianyuKeyword: string;
}) {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [key, setKey] = useState("");
  const [redeemMsg, setRedeemMsg] = useState<{ ok: boolean; text: string; keepKey?: boolean } | null>(null);
  const [redeeming, setRedeeming] = useState(false);
  const [buying, setBuying] = useState<string | null>(null);
  const [buyErr, setBuyErr] = useState("");
  const [orders, setOrders] = useState<OrderRow[]>([]);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/pay/orders");
      if (r.status === 401) {
        setUser(null);
        setOrders([]);
      } else {
        const d = (await r.json()) as { user: UserInfo | null; orders: OrderRow[] };
        setUser(d.user);
        setOrders(d.orders ?? []);
      }
    } catch {
      // 忽略网络错误
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    load();
    const h = () => load();
    window.addEventListener("tb:refresh", h);
    return () => window.removeEventListener("tb:refresh", h);
  }, [load]);

  async function buy(packageId: string) {
    if (buying) return;
    setBuying(packageId);
    setBuyErr("");
    try {
      const r = await fetch("/api/pay/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packageId }),
      });
      const d = (await r.json()) as { payUrl?: string; error?: string };
      if (!r.ok || !d.payUrl) {
        setBuyErr(d.error || "下单失败，请重试");
        return;
      }
      window.location.href = d.payUrl;
    } catch {
      setBuyErr("网络异常，请重试");
    } finally {
      setBuying(null);
    }
  }

  async function redeem() {
    if (!key.trim() || redeeming) return;
    setRedeeming(true);
    setRedeemMsg(null);
    try {
      const r = await fetch("/api/auth/card", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: key.trim() }),
      });
      const d = (await r.json()) as {
        credited?: number;
        user?: UserInfo;
        guestCreated?: boolean;
        guestRecovered?: boolean;
        error?: string;
      };
      if (!r.ok || d.error) {
        setRedeemMsg({ ok: false, text: d.error || "兑换失败" });
        return;
      }
      const target = getTool(new URLSearchParams(window.location.search).get("tool") ?? "");
      if (target?.enabled) {
        if (d.guestCreated) window.alert(`已到账 ${d.credited} 点。请保留卡密，换设备时可用它找回临时账号。`);
        window.location.replace(`/tools/${target.id}`);
        return;
      }
      if (d.guestRecovered) {
        setRedeemMsg({ ok: true, text: `已找回对应的临时账号，当前余额 ${d.user?.points ?? 0} 点` });
        setKey("");
        window.dispatchEvent(new Event("tb:refresh"));
        load();
      } else {
        setRedeemMsg({
          ok: true,
          keepKey: d.guestCreated,
          text: d.guestCreated
            ? `兑换成功，到账 ${d.credited} 点（已自动创建临时账号，无需注册）`
            : `兑换成功，到账 ${d.credited} 点`,
        });
        setKey("");
        window.dispatchEvent(new Event("tb:refresh"));
        load();
      }
    } catch {
      setRedeemMsg({ ok: false, text: "网络异常，请重试" });
    } finally {
      setRedeeming(false);
    }
  }

  if (!loaded) {
    return <div className="h-64 animate-pulse rounded-2xl bg-slate-100" />;
  }

  return (
    <div className="space-y-8">
      {/* 当前账户 */}
      {user && (
        <div className="flex items-center justify-between rounded-2xl border border-sky-200/80 bg-sky-50/60 px-6 py-4">
          <div className="text-[14px] text-sky-900">
            <span className="text-sky-600">当前账户</span>
            <b className="ml-2">{user.username}</b>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-[13px] text-sky-600">剩余</span>
            <span className="text-[24px] font-bold tabular-nums leading-none text-sky-700">{user.points}</span>
            <span className="text-[13px] text-sky-600">点</span>
          </div>
        </div>
      )}

      {/* 在线购买需登录（卡密兑换免注册，见下方） */}
      {!user && ONLINE_PURCHASE_ENABLED && (
        <div className="rounded-2xl border border-slate-200/80 bg-white px-7 py-10 text-center">
          <p className="text-[15px] font-medium text-slate-700">登录后即可在线购买点数</p>
          <p className="mt-1.5 text-[13.5px] text-slate-400">
            邮箱验证码登录，首次自动注册送 <b className="tabular-nums text-sky-600">{signupBonus}</b> 点；闲鱼购买的卡密无需注册，直接在下方兑换
          </p>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event("tb:focus-login"))}
            className="mt-6 inline-flex h-10.5 items-center rounded-xl bg-sky-500 px-6 text-[14px] font-semibold text-white transition hover:bg-sky-600"
          >
            去登录 / 注册
          </button>
        </div>
      )}

      {/* 套餐购买 */}
      {user && ONLINE_PURCHASE_ENABLED && (
      <section className="space-y-4">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[17px] font-semibold text-slate-900">在线购买</h2>
          <span className="text-[12.5px] text-slate-400">
            {firstRechargeBonus > 0 ? (
              <span className="mr-3 rounded-md bg-emerald-50 px-2 py-0.5 text-[12px] font-medium text-emerald-700">
                首次充值加送 {firstRechargeBonus} 点
              </span>
            ) : null}
            支付成功后点数自动到账
          </span>
        </div>
        {buyErr && (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-[13.5px] text-red-600">
            {buyErr}
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          {POINTS_PACKAGES.map((pkg) => (
            <div
              key={pkg.id}
              className={`flex flex-col rounded-2xl border p-5 ${
                pkg.recommended ? "border-sky-300 bg-sky-50/40" : "border-slate-200/80 bg-white"
              }`}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-[15px] font-semibold text-slate-900">{pkg.name}</h3>
                {pkg.recommended && (
                  <span className="rounded-md bg-sky-500 px-2 py-0.5 text-[11px] font-medium text-white">推荐</span>
                )}
              </div>
              <div className="mt-3.5 flex items-baseline gap-1.5">
                <span className="text-[28px] font-bold leading-none tracking-[-0.03em] tabular-nums text-slate-900">
                  {pkg.points}
                </span>
                <span className="text-[13px] text-slate-500">点</span>
                <span className="ml-auto text-[15px] font-semibold tabular-nums text-slate-700">
                  {formatPrice(pkg.priceCents)}
                </span>
              </div>
              <p className="mt-2.5 flex-1 text-[12.5px] leading-[1.55] text-slate-400">{pkg.tagline}</p>
              <button
                type="button"
                onClick={() => buy(pkg.id)}
                disabled={buying !== null}
                className="mt-4 h-9.5 rounded-xl bg-sky-500 text-[13.5px] font-semibold text-white transition hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {buying === pkg.id ? "下单中…" : "立即购买"}
              </button>
            </div>
          ))}
        </div>
      </section>
      )}

      {/* 卡密兑换 */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-6">
        <h2 className="text-[17px] font-semibold text-slate-900">卡密兑换</h2>
        <p className="mt-1 text-[13px] text-slate-400">
          {user ? (
            <>
              闲鱼购买的卡密在此兑换，整卡剩余点数一次性转入账户
            </>
          ) : (
            <>
              无需注册：输入闲鱼购买的卡密即可直接使用，系统自动创建临时账号，点数即时到账
            </>
          )}
          {xianyuKeyword && (
            <>
              ；点数用完可回闲鱼搜索「<b className="text-slate-600">{xianyuKeyword}</b>
              」再次购买，秒发货
            </>
          )}
        </p>
        <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
          <input
            value={key}
            onChange={(e) => {
              setKey(e.target.value.toUpperCase());
              if (redeemMsg) setRedeemMsg(null);
            }}
            onKeyDown={(e) => e.key === "Enter" && redeem()}
            placeholder="输入卡密，如 EB-XXXX-XXXX-XXXX"
            className="h-10.5 flex-1 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 font-mono text-[14px] tracking-wide text-slate-800 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 outline-none transition focus:border-sky-400 focus:bg-white focus:ring-2 focus:ring-sky-500/15"
          />
          <button
            type="button"
            onClick={redeem}
            disabled={redeeming || !key.trim()}
            className="h-10.5 shrink-0 rounded-xl bg-slate-800 px-6 text-[13.5px] font-semibold text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {redeeming ? "兑换中…" : "兑换"}
          </button>
        </div>
        {redeemMsg && (
          <>
            <p
              role="alert"
              className={`mt-3 rounded-xl px-4 py-2.5 text-[13.5px] ${
                redeemMsg.ok
                  ? "border border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border border-red-200 bg-red-50 text-red-600"
              }`}
            >
              {redeemMsg.text}
            </p>
            {redeemMsg.ok && redeemMsg.keepKey && (
              <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-[13px] text-amber-700">
                请保存好这张卡密：换浏览器或清除缓存后，重新输入卡密即可找回上面的点数
              </p>
            )}
            {redeemMsg.ok && xianyuKeyword && (
              <p className="mt-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-[13px] text-sky-700">
                点数用完了？回闲鱼搜索「<b>{xianyuKeyword}</b>」拍标准卡更划算（约 ¥0.5/点）
              </p>
            )}
          </>
        )}
      </section>

      {/* 最近订单 */}
      {user && ONLINE_PURCHASE_ENABLED && (
      <section className="rounded-2xl border border-slate-200/80 bg-white p-6">
        <h2 className="text-[17px] font-semibold text-slate-900">最近订单</h2>
        {orders.length === 0 ? (
          <p className="py-10 text-center text-[13.5px] text-slate-400">暂无订单记录</p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
            {orders.map((o) => (
              <li key={o.orderNo} className="flex items-center justify-between gap-4 py-3.5 text-[13.5px]">
                <div className="min-w-0">
                  <p className="font-mono text-[13px] text-slate-700">{o.orderNo}</p>
                  <p className="mt-0.5 text-[12.5px] text-slate-400">{fmtTime(o.createdAt)}</p>
                </div>
                <div className="flex shrink-0 items-center gap-3.5">
                  <span className="tabular-nums text-slate-700">
                    {o.points} 点 · {formatPrice(o.amountCents)}
                  </span>
                  {o.status === "paid" ? (
                    <span className="rounded-md bg-emerald-50 px-2.5 py-0.5 text-[12px] text-emerald-700">已支付</span>
                  ) : o.status === "pending" ? (
                    <Link
                      href={`/pay/${o.orderNo}`}
                      className="rounded-md bg-sky-50 px-2.5 py-0.5 text-[12px] font-medium text-sky-700 transition hover:bg-sky-100"
                    >
                      待支付 · 去支付
                    </Link>
                  ) : (
                    <span className="rounded-md bg-slate-100 px-2.5 py-0.5 text-[12px] text-slate-500">已过期</span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      )}
    </div>
  );
}
