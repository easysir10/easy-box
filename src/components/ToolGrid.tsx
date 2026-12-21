"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  getToolAccess,
  TOOL_CATEGORIES,
  type ToolAccess,
  type ToolCategory,
  type ToolDef,
  toolSearchText,
} from "@/lib/pricing";
import ToolIcon, { getCategoryTheme } from "@/components/ToolIcon";
import PriceBadge, { accessAccentClass } from "@/components/PriceBadge";

const ACCESS_ORDER: Record<ToolAccess, number> = { free: 0, preview: 1, paid: 2 };

function matchesQuery(t: ToolDef, q: string) {
  if (!q) return true;
  return toolSearchText(t).replace(/\s+/g, "").includes(q.replace(/\s+/g, ""));
}

export default function ToolGrid({
  tools,
  filterable = false,
}: {
  tools: ToolDef[];
  filterable?: boolean;
}) {
  const [category, setCategory] = useState<"all" | ToolCategory>("all");
  const [query, setQuery] = useState("");
  const [favorites, setFavorites] = useState<string[]>([]);
  const [saveError, setSaveError] = useState(false);
  function toggle(id: string) {
    const next = favorites.includes(id) ? favorites.filter(item => item !== id) : [...favorites, id];
    try {
      localStorage.setItem("tb:favorites", JSON.stringify(next));
      setFavorites(next);
      setSaveError(false);
      window.dispatchEvent(new Event("tb:favorites"));
    } catch { setSaveError(true); }
  }
  function search(value: string) {
    setCategory("all");
    setQuery(value);
    window.dispatchEvent(new CustomEvent("tb:grid-search", { detail: value }));
  }

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("tb:favorites") || "[]");
      if (Array.isArray(saved)) setFavorites(saved);
    } catch { /* 没有本机收藏 */ }
    const onSearch = (e: Event) => {
      setCategory("all");
      const value = (e as CustomEvent<string>).detail;
      if (typeof value === "string") setQuery(value);
    };
    window.addEventListener("tb:search", onSearch);
    return () => window.removeEventListener("tb:search", onSearch);
  }, []);

  const q = query.trim().toLowerCase();
  const order = useMemo(() => new Map(tools.map((t, i) => [t.id, i])), [tools]);

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const cat of TOOL_CATEGORIES) map[cat.id] = 0;
    for (const t of tools) {
      if (!matchesQuery(t, q)) continue;
      map.all += 1;
      map[t.category] = (map[t.category] || 0) + 1;
    }
    return map;
  }, [tools, q]);

  const filtered = useMemo(() => {
    return tools
      .filter((t) => {
        if (filterable && category !== "all" && t.category !== category) return false;
        if (filterable && !matchesQuery(t, q)) return false;
        return true;
      })
      .sort((a, b) => {
        const byAccess = ACCESS_ORDER[getToolAccess(a)] - ACCESS_ORDER[getToolAccess(b)];
        if (byAccess !== 0) return byAccess;
        return (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0);
      });
  }, [tools, filterable, category, q, order]);

  const grouped = useMemo(() => {
    if (!filterable || category !== "all") {
      return [{ id: category, items: filtered }] as {
        id: "all" | ToolCategory;
        items: ToolDef[];
      }[];
    }
    return TOOL_CATEGORIES.filter((cat) => cat.id !== "all")
      .map((cat) => ({
        id: cat.id,
        items: filtered.filter((t) => t.category === cat.id),
      }))
      .filter((g) => g.items.length > 0);
  }, [filterable, category, filtered]);

  function resetFilters() {
    search("");
  }

  return (
    <div className="space-y-5">
      {filterable && (
        <div className="z-20 -mx-1 rounded-2xl border border-slate-200/80 bg-white/95 px-3 py-3 shadow-sm shadow-slate-900/5 backdrop-blur-md md:sticky md:top-16 sm:px-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="tablist"
              aria-label="工具分类"
            >
              {TOOL_CATEGORIES.map((cat) => {
                const count = categoryCounts[cat.id] ?? 0;
                if (cat.id !== "all" && count === 0) return null;
                const active = category === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setCategory(cat.id)}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium transition ${
                      active
                        ? "bg-slate-900 text-white"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    <span>{cat.label}</span>
                    <span
                      className={`text-[11px] tabular-nums ${
                        active ? "text-white/70" : "text-slate-400"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative w-full lg:w-64">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <input
                value={query}
                onChange={(e) => search(e.target.value)}
                placeholder="搜索工具…"
                className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-8 text-[13px] text-slate-800 placeholder:text-slate-400 outline-none transition focus:border-sky-400 focus:bg-white focus:ring-2 focus:ring-sky-500/15"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => search("")}
                  aria-label="清空搜索"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-600"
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
        </div>
      )}

      {saveError && <p role="alert" className="text-sm text-red-700">无法保存收藏，请允许本机存储。</p>}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-14 text-center">
          <p className="text-[14px] text-slate-500">
            {query ? `未找到匹配「${query}」的工具` : "当前筛选下没有工具"}
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-3.5 h-9 rounded-lg bg-sky-50 px-4 text-[13px] font-medium text-sky-700 hover:bg-sky-100"
          >
            查看全部工具
          </button>
        </div>
      ) : (
        <div className="space-y-8">
          {grouped.map((group) => {
            const theme =
              group.id === "all" ? null : getCategoryTheme(group.id as ToolCategory);
            const catLabel =
              TOOL_CATEGORIES.find((c) => c.id === group.id)?.label ?? theme?.label;
            return (
              <section key={String(group.id)} className="space-y-3">
                {filterable && category === "all" && theme && (
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`flex h-7 w-7 items-center justify-center rounded-md ${theme.iconBg} ${theme.iconText}`}
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-current" />
                    </span>
                    <h3 className="text-[14px] font-semibold text-slate-800">{catLabel}</h3>
                    <span className="text-[12px] tabular-nums text-slate-400">
                      {group.items.length}
                    </span>
                  </div>
                )}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                  {group.items.map((t) =>
                    t.enabled ? (
                      <div key={t.id} className="relative min-w-0">
                        <ToolCard tool={t} />
                        <button onClick={() => toggle(t.id)} aria-label={`收藏${t.name}`} aria-pressed={favorites.includes(t.id)}
                          className="absolute right-1 top-1/2 h-10 w-10 -translate-y-1/2 rounded-lg text-xl text-slate-500 hover:bg-slate-100 aria-pressed:text-amber-600">
                          {favorites.includes(t.id) ? "★" : "☆"}
                        </button>
                      </div>
                    ) : (
                      <UpcomingCard key={t.id} tool={t} />
                    )
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ToolCard({ tool: t }: { tool: ToolDef }) {
  const theme = getCategoryTheme(t.category);
  return (
    <Link
      href={`/tools/${t.id}`}
      className={`group flex items-start gap-3 rounded-xl border border-slate-200/80 border-l-[3px] bg-white pl-3.5 pr-12 py-3 transition hover:-translate-y-px hover:border-slate-300 hover:shadow-sm ${accessAccentClass(t)}`}
    >
      <span
        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${theme.iconBg} ${theme.iconText}`}
      >
        <ToolIcon id={t.id} className="h-[18px] w-[18px]" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <h3 className="truncate text-[14px] font-semibold tracking-[-0.01em] text-slate-900 group-hover:text-sky-700">
            {t.name}
          </h3>
          <PriceBadge tool={t} compact />
        </div>
        <p className="mt-0.5 line-clamp-1 text-[12.5px] leading-[1.5] text-slate-500">
          {t.tagline}
        </p>
      </div>
    </Link>
  );
}

function UpcomingCard({ tool: t }: { tool: ToolDef }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-dashed border-slate-200 bg-white/60 px-3.5 py-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
        <ToolIcon id={t.id} className="h-[18px] w-[18px]" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <h3 className="truncate text-[14px] font-medium text-slate-600">{t.name}</h3>
          <span className="shrink-0 text-[11.5px] text-slate-400">
            {t.phase === 2 ? "二期" : "三期"}
          </span>
        </div>
        <p className="mt-0.5 truncate text-[12.5px] text-slate-400">{t.tagline}</p>
      </div>
    </div>
  );
}
