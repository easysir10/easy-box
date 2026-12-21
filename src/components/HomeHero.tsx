"use client";

import { useState } from "react";
import Link from "next/link";
import { HOME_SCENES } from "@/lib/pricing";

export default function HomeHero({
  siteName,
  keyword,
}: {
  siteName: string;
  keyword: string;
}) {
  const [query, setQuery] = useState("");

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
        className="mt-6 flex flex-col gap-2 sm:flex-row"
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
          placeholder="搜索：微信发不了、报名照、苹果照片、会议记录…"
          className="h-12 min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 text-[14.5px] outline-none focus:border-sky-400 focus:bg-white focus:ring-2 focus:ring-sky-500/15"
        />
        <button
          type="submit"
          className="h-12 rounded-xl bg-sky-500 px-6 text-[14.5px] font-semibold text-white hover:bg-sky-600"
        >
          查找工具
        </button>
      </form>

      <div className="mt-5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {HOME_SCENES.map((scene) => (
          <Link
            key={scene.toolId}
            href={`/tools/${scene.toolId}`}
            className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-4 py-3 transition hover:border-sky-300 hover:bg-sky-50/60"
          >
            <p className="text-[14px] font-semibold text-slate-800">{scene.title}</p>
            <p className="mt-0.5 text-[12.5px] text-slate-500">{scene.desc}</p>
          </Link>
        ))}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3 text-[13px] text-slate-500">
        <Link href="/recharge" className="font-medium text-sky-700 hover:underline">
          已购卡密，去兑换
        </Link>
        <span>闲鱼搜索「{keyword || `${siteName}卡密`}」拍下后，到对应工具页输入卡密即可使用。</span>
      </div>
    </section>
  );
}
