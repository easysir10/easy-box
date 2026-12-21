"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { TOOL_CATEGORIES, type ToolCategory, type ToolDef } from "@/lib/pricing";
import ToolIcon, { getCategoryTheme } from "@/components/ToolIcon";

export default function ToolGrid({
  tools,
  filterable = false,
}: {
  tools: ToolDef[];
  filterable?: boolean;
}) {
  const [category, setCategory] = useState<"all" | ToolCategory>("all");
  const [query, setQuery] = useState("");

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: tools.length };
    for (const t of tools) {
      map[t.category] = (map[t.category] || 0) + 1;
    }
    return map;
  }, [tools]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tools.filter((t) => {
      if (filterable && category !== "all" && t.category !== category) return false;
      if (filterable && q) {
        const hay = `${t.name} ${t.tagline} ${t.desc}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tools, filterable, category, query]);

  return (
    <div className="space-y-6">
      {filterable && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div
            className="flex flex-wrap items-center gap-2"
            role="tablist"
            aria-label="工具分类"
          >
            {TOOL_CATEGORIES.map((cat) => {
              const count = counts[cat.id] ?? 0;
              if (cat.id !== "all" && count === 0) return null;
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  role="tab"
                  aria-selected={active}
                  onClick={() => setCategory(cat.id)}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-[13.5px] font-medium transition ${
                    active
                      ? "bg-sky-500 text-white"
                      : "border border-slate-200/80 bg-white text-slate-600 hover:border-sky-200 hover:text-sky-700"
                  }`}
                >
                  <span>{cat.label}</span>
                  <span
                    className={`text-[12px] tabular-nums ${
                      active ? "text-sky-100" : "text-slate-400"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-68">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索工具…"
              className="h-9 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-8 text-[13.5px] text-slate-800 placeholder:text-slate-400 outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-500/15"
            />
            {query && (
              <button
                onClick={() => setQuery("")}
                aria-label="清空搜索"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-600"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="h-3.5 w-3.5"
                >
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-14 text-center">
          <p className="text-[14px] text-slate-500">未找到匹配「{query}」的工具</p>
          <button
            onClick={() => {
              setCategory("all");
              setQuery("");
            }}
            className="mt-3.5 h-9 rounded-lg bg-sky-50 px-4 text-[13px] font-medium text-sky-700 hover:bg-sky-100"
          >
            查看全部工具
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((t) => {
            const theme = getCategoryTheme(t.category);
            return t.enabled ? (
              <Link
                key={t.id}
                href={`/tools/${t.id}`}
                className="group flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-6 transition-all hover:-translate-y-0.5 hover:border-sky-300 hover:shadow-sm hover:shadow-sky-500/5"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <span
                      className={`flex h-11 w-11 items-center justify-center rounded-xl ${theme.iconBg} ${theme.iconText}`}
                    >
                      <ToolIcon id={t.id} className="h-[22px] w-[22px]" />
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-1 text-[12px] font-semibold tabular-nums ${
                        t.previewFree
                          ? "bg-emerald-50 text-emerald-700"
                          : t.cost === 0
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-sky-50 text-sky-700"
                      }`}
                    >
                      {t.previewFree ? "预览免费" : t.cost === 0 ? "免费" : `${t.cost} 点/次`}
                    </span>
                  </div>

                  <h3 className="mt-4 text-[16px] font-semibold tracking-[-0.01em] text-slate-900 transition-colors group-hover:text-sky-600">
                    {t.name}
                  </h3>
                  <p className="mt-1.5 text-[13.5px] leading-[1.6] text-slate-500">
                    {t.tagline}
                  </p>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3.5 text-[12.5px] text-slate-400">
                  <span className="truncate">
                    {t.multiple
                      ? `最多 ${t.maxFiles} 个 · ≤${t.maxSizeMB}MB`
                      : `单文件 ≤${t.maxSizeMB}MB`}
                  </span>
                  <span className="ml-2 inline-flex shrink-0 items-center gap-1 font-medium text-slate-400 transition-colors group-hover:text-sky-600">
                    打开
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="h-3.5 w-3.5"
                      aria-hidden="true"
                    >
                      <path d="M5 12h14" />
                      <path d="m12 5 7 7-7 7" />
                    </svg>
                  </span>
                </div>
              </Link>
            ) : (
              <div
                key={t.id}
                className="flex items-center gap-3.5 rounded-xl border border-dashed border-slate-200 bg-white/60 p-4.5"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                  <ToolIcon id={t.id} className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="truncate text-[14.5px] font-medium text-slate-600">
                      {t.name}
                    </h3>
                    <span className="shrink-0 text-[12px] text-slate-400">
                      {t.phase === 2 ? "二期" : "三期"}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-[12.5px] text-slate-400">
                    {t.tagline}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
