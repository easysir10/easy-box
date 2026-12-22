"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { HOME_SCENES, TOOLS, toolSearchText } from "@/lib/pricing";
import ToolIcon, { getCategoryTheme } from "./ToolIcon";

export default function HomeHero({
  siteName,
  keyword,
}: {
  siteName: string;
  keyword: string;
}) {
  const [query, setQuery] = useState("");
  const [saved, setSaved] = useState<string[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const term = query.trim().toLowerCase().replace(/\s+/g, "");
  const matches = TOOLS.filter(t => t.enabled && toolSearchText(t).replace(/\s+/g, "").includes(term));
  useEffect(() => {
    const refresh = () => {
      try {
        for (const [key, set] of [["tb:recent", setRecent], ["tb:favorites", setSaved]] as const) {
          const ids = JSON.parse(localStorage.getItem(key) || "[]");
          if (Array.isArray(ids)) set(ids.filter(id => TOOLS.some(t => t.enabled && t.id === id)));
        }
      } catch { /* 无本机记录 */ }
    };
    const sync = (e: Event) => setQuery((e as CustomEvent<string>).detail);
    refresh();
    window.addEventListener("tb:favorites", refresh);
    window.addEventListener("tb:grid-search", sync);
    return () => {
      window.removeEventListener("tb:favorites", refresh);
      window.removeEventListener("tb:grid-search", sync);
    };
  }, []);

  function applySearch(value: string) {
    setQuery(value);
    window.dispatchEvent(new CustomEvent("tb:search", { detail: value }));
    document.getElementById("all-tools")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white px-6 py-7 sm:px-9 sm:py-8">
      <p className="text-[13px] font-medium text-sky-700">{siteName} · 在线处理</p>
      <h1 className="mt-2 text-[28px] font-bold leading-[1.2] tracking-[-0.03em] text-slate-900 sm:text-[34px]">
        文件处理，一次搞定
      </h1>
      <p className="mt-3 max-w-2xl text-[15px] leading-[1.7] text-slate-500">
        不用安装软件，不用开会员。免费工具可直接试用，付费工具按次扣点，失败自动退回。
      </p>

      <form
        className="mt-5 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          applySearch(query);
        }}
      >
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            window.dispatchEvent(new CustomEvent("tb:search", { detail: e.target.value }));
          }}
          type="search" aria-label="搜索工具或场景"
          placeholder="报名照、苹果照片、会议记录…"
          className="h-12 min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 text-[14.5px] outline-none focus:border-sky-400 focus:bg-white focus:ring-2 focus:ring-sky-500/15"
        />
        <button
          type="submit"
          className="h-12 shrink-0 rounded-xl bg-sky-700 px-3 text-sm font-semibold text-white hover:bg-sky-800 sm:px-6"
        >
          查找工具
        </button>
      </form>

      {term ? <div aria-live="polite" className="mt-4 flex flex-wrap gap-2 text-sm text-slate-700">
        {!matches.length && <span>没有匹配的工具，试试更短的关键词。</span>}
        {matches.map(t => <Link key={t.id} href={`/tools/${t.id}`} className="rounded-lg bg-sky-50 px-3 py-2.5 text-sky-900 hover:bg-sky-100">{t.name}</Link>)}
      </div> : <div className="mt-5 grid grid-cols-2 gap-2.5 lg:grid-cols-3">
        {HOME_SCENES.map((scene) => (
          <Link
            key={scene.toolId}
            href={`/tools/${scene.toolId}${scene.toolId === "image-matting" ? "?bg=white&canvas=800&margin=5" : ""}`}
            className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-3 transition hover:border-sky-300 hover:bg-sky-50/60 sm:px-4"
          >
            <ToolIcon id={scene.toolId} className={`mb-2 h-5 w-5 ${getCategoryTheme(TOOLS.find(t => t.id === scene.toolId)!.category).iconText}`} />
            <p className="text-[14px] font-semibold text-slate-800">{scene.title}</p>
            <p className="mt-0.5 text-[12.5px] text-slate-500">{scene.desc}</p>
          </Link>
        ))}
      </div>}
      {!term && (
        <Link href="/solutions" className="mt-3 inline-flex text-[13px] font-medium text-sky-700 hover:underline">
          按具体需求查看使用场景 →
        </Link>
      )}
      {!term && [["我的收藏", saved], ["最近使用", recent.filter(id => !saved.includes(id))]].map(([label, ids]) =>
        Array.isArray(ids) && ids.length > 0 && <div key={String(label)} className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <span className="text-slate-500">{label}</span>
          {ids.map(id => <Link key={id} className="py-1 text-sky-800 hover:underline" href={`/tools/${id}`}>{TOOLS.find(t => t.id === id)?.name}</Link>)}
        </div>)}

      <div className="mt-5 flex flex-wrap items-center gap-3 text-[13px] text-slate-500">
        <Link href="/recharge" className="font-medium text-sky-700 hover:underline">
          已购卡密，去兑换
        </Link>
        <span>闲鱼搜索「{keyword || `${siteName}卡密`}」拍下后，到对应工具页输入卡密即可使用。</span>
      </div>
    </section>
  );
}
