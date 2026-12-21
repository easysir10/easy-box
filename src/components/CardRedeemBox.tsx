"use client";

import { useState } from "react";
import { submitCard } from "@/lib/redeem";

export default function CardRedeemBox({
  compact = false,
  onSuccess,
}: {
  compact?: boolean;
  onSuccess?: (notice: string) => void;
}) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function redeem() {
    if (!key.trim() || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await submitCard(key);
      const d = (await r.json()) as {
        credited?: number;
        guestCreated?: boolean;
        guestRecovered?: boolean;
        user?: { points: number };
        error?: string;
      };
      if (!r.ok || d.error) {
        setMsg({ ok: false, text: d.error || "兑换失败" });
        return;
      }
      setKey("");
      setMsg({
        ok: true,
        text: d.guestRecovered
          ? `已找回临时账号，当前 ${d.user?.points ?? 0} 点`
          : d.guestCreated
            ? `已到账 ${d.credited} 点。请保留卡密，换设备时可凭卡密找回`
            : `兑换成功，到账 ${d.credited} 点`,
      });
      window.dispatchEvent(new Event("tb:refresh"));
      onSuccess?.(d.guestRecovered ? "已找回临时账号，试用任务已转入。" :
        `到账 ${d.credited} 点。${d.guestCreated ? "请保管卡密，换设备时凭卡密找回。" : ""}`);
    } catch {
      setMsg({ ok: false, text: "网络异常，请重试" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={compact ? "space-y-2" : "space-y-2.5"}>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          value={key}
          onChange={(e) => setKey(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void redeem();
          }}
          aria-label="兑换或找回卡密账号"
          placeholder="输入新卡密或找回已有卡密账号"
          className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-[13.5px] outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-500/15"
        />
        <button
          type="button"
          onClick={() => void redeem()}
          disabled={busy || !key.trim()}
          className="h-10 shrink-0 rounded-lg bg-sky-500 px-4 text-[13.5px] font-semibold text-white hover:bg-sky-600 disabled:opacity-50"
        >
          {busy ? "兑换中…" : "兑换并继续"}
        </button>
      </div>
      {msg && (
        <p className={`text-[12.5px] ${msg.ok ? "text-emerald-700" : "text-red-600"}`}>{msg.text}</p>
      )}
    </div>
  );
}
