"use client";

import { useCallback, useEffect, useState } from "react";

type CardInfo = { key: string; points: number; totalPoints: number };

export default function CardStatus() {
  const [card, setCard] = useState<CardInfo | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [key, setKey] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/auth/me");
      const d = (await r.json()) as { card: CardInfo | null };
      setCard(d.card);
    } catch {
      // 忽略网络错误
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    refresh();
    const h = () => refresh();
    window.addEventListener("tb:refresh", h);
    return () => window.removeEventListener("tb:refresh", h);
  }, [refresh]);

  async function activate() {
    if (!key.trim() || busy) return;
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/auth/card", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: key.trim() }),
      });
      const d = (await r.json()) as { card?: CardInfo; error?: string };
      if (!r.ok || !d.card) {
        setErr(d.error || "激活失败");
      } else {
        setCard(d.card);
        setKey("");
        window.dispatchEvent(new Event("tb:refresh"));
      }
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setCard(null);
    window.dispatchEvent(new Event("tb:refresh"));
  }

  if (!loaded) return <div className="h-8" />;

  if (!card) {
    return (
      <div className="flex items-center gap-2">
        <input
          value={key}
          onChange={(e) => setKey(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && activate()}
          placeholder="输入卡密"
          className="w-40 rounded-md border border-gray-300 px-2 py-1 text-sm outline-none focus:border-amber-500"
        />
        <button
          onClick={activate}
          disabled={busy}
          className="rounded-md bg-amber-500 px-3 py-1 text-sm font-medium text-white hover:bg-amber-600 disabled:opacity-50"
        >
          激活
        </button>
        {err && <span className="text-xs text-red-500">{err}</span>}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="rounded-full bg-amber-100 px-3 py-1 text-amber-700">
        剩余 <b>{card.points}</b> 点
      </span>
      <button onClick={logout} className="text-gray-400 hover:text-gray-600">
        退出
      </button>
    </div>
  );
}
