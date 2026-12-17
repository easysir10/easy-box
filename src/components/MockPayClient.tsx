"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { formatPrice } from "@/lib/pricing";

type OrderInfo = {
  orderNo: string;
  points: number;
  amountCents: number;
  status: "pending" | "paid" | "expired";
  createdAt: number;
};

export default function MockPayClient({ order, username }: { order: OrderInfo; username: string }) {
  const [status, setStatus] = useState(order.status);
  const [paying, setPaying] = useState(false);
  const [err, setErr] = useState("");
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const poll = useCallback(async () => {
    try {
      const r = await fetch(`/api/pay/orders/${order.orderNo}`);
      if (!r.ok) return;
      const d = (await r.json()) as { status: OrderInfo["status"] };
      setStatus(d.status);
    } catch {
      // 忽略
    }
  }, [order.orderNo]);

  useEffect(() => {
    if (status !== "pending") {
      if (timerRef.current) clearInterval(timerRef.current);
      return;
    }
    timerRef.current = setInterval(poll, 2500);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [poll, status]);

  async function confirmPay() {
    if (paying) return;
    setPaying(true);
    setErr("");
    try {
      const r = await fetch("/api/pay/mock/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderNo: order.orderNo }),
      });
      const d = (await r.json()) as { status?: string; error?: string };
      if (!r.ok) {
        setErr(d.error || "支付失败，请重试");
      } else {
        setStatus((d.status as OrderInfo["status"]) ?? "paid");
        window.dispatchEvent(new Event("tb:refresh"));
      }
    } catch {
      setErr("网络异常，请重试");
    } finally {
      setPaying(false);
    }
  }

  return (
    <div className="mx-auto max-w-md space-y-5">
      <div className="rounded-2xl border border-slate-200/80 bg-white px-7 py-8">
        {/* 模拟渠道头部 */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <span className="text-[14.5px] font-semibold text-slate-800">模拟收银台</span>
          <span className="rounded-md bg-amber-50 px-2.5 py-0.5 text-[12px] font-medium text-amber-600">
            演示环境 · 未接入真实支付
          </span>
        </div>

        <div className="py-7 text-center">
          <p className="text-[13px] text-slate-400">订单金额</p>
          <p className="mt-2 text-[40px] font-bold leading-none tracking-[-0.03em] tabular-nums text-slate-900">
            {formatPrice(order.amountCents)}
          </p>
          <p className="mt-2.5 text-[13.5px] text-slate-500">
            购买 <b className="tabular-nums text-slate-700">{order.points}</b> 点 · 收款账户{" "}
            <b>{username}</b>
          </p>
          <p className="mt-1 font-mono text-[12px] text-slate-400">{order.orderNo}</p>
        </div>

        {status === "pending" && (
          <div className="space-y-3 border-t border-slate-100 pt-6">
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-500 text-[15px] font-bold text-white">
                支
              </span>
              <div className="flex-1 text-[13.5px] text-slate-600">
                模拟支付宝付款
                <span className="block text-[12px] text-slate-400">点击下方按钮即视为支付成功</span>
              </div>
            </div>
            <button
              type="button"
              onClick={confirmPay}
              disabled={paying}
              className="h-11.5 w-full rounded-xl bg-sky-500 text-[15px] font-semibold text-white transition hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {paying ? "支付中…" : `模拟支付 ${formatPrice(order.amountCents)}`}
            </button>
            {err && <p className="text-center text-[13px] text-red-500">{err}</p>}
            <p className="text-center text-[12.5px] text-slate-400">
              接入真实支付渠道后，此处将跳转支付宝 / 微信完成付款
            </p>
          </div>
        )}

        {status === "paid" && (
          <div className="space-y-4 border-t border-slate-100 pt-6 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="h-6 w-6">
                <path d="M20 6 9 17l-5-5" />
              </svg>
            </span>
            <p className="text-[16px] font-semibold text-slate-900">支付成功</p>
            <p className="text-[13.5px] text-slate-500">
              <b className="tabular-nums text-sky-600">{order.points}</b> 点已到账，正在跳转…
            </p>
            <Link
              href="/recharge"
              className="inline-flex h-10 items-center rounded-xl bg-sky-500 px-6 text-[13.5px] font-semibold text-white transition hover:bg-sky-600"
            >
              返回充值页
            </Link>
          </div>
        )}

        {status === "expired" && (
          <div className="border-t border-slate-100 pt-6 text-center">
            <p className="text-[14px] text-slate-500">订单已过期，请重新下单</p>
            <Link
              href="/recharge"
              className="mt-4 inline-flex h-10 items-center rounded-xl bg-sky-500 px-6 text-[13.5px] font-semibold text-white transition hover:bg-sky-600"
            >
              返回充值页
            </Link>
          </div>
        )}
      </div>

      <p className="text-center text-[12.5px] text-slate-400">
        支付遇到问题？回闲鱼联系卖家，或直接使用卡密兑换
      </p>
    </div>
  );
}
