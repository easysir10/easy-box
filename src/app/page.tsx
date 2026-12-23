import type { Metadata } from "next";
import Link from "next/link";
import { SITE } from "@/lib/site";
import {
  FEATURED_TOOL_IDS,
  getTool,
  TOOLS,
} from "@/lib/pricing";
import HomeHero from "@/components/HomeHero";
import ToolGrid from "@/components/ToolGrid";
import ToolIcon, { getCategoryTheme } from "@/components/ToolIcon";
import PriceBadge, { accessAccentClass } from "@/components/PriceBadge";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default async function Home() {
  const active = TOOLS.filter((t) => t.enabled);
  const featured = FEATURED_TOOL_IDS.map((id) => getTool(id)).filter((t) => t?.enabled);

  return (
    <div className="space-y-12">
      <HomeHero siteName={SITE.name} />

      <section className="space-y-4">
        <div>
          <h2 className="text-[19px] font-semibold tracking-[-0.015em] text-slate-900">常用工具</h2>
          <p className="mt-1 text-[13px] text-slate-500">全部免费使用；上传、处理和下载均在浏览器中完成，每日设有防滥用额度。</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {featured.map((t) => {
            if (!t) return null;
            const theme = getCategoryTheme(t.category);
            return (
              <Link
                key={t.id}
                href={`/tools/${t.id}`}
                className={`group flex items-start gap-3 rounded-xl border border-slate-200/80 border-l-[3px] bg-white px-4 py-3.5 transition hover:border-slate-300 ${accessAccentClass(t)}`}
              >
                <span className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${theme.iconBg} ${theme.iconText}`}>
                  <ToolIcon id={t.id} className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-[15px] font-semibold text-slate-900 group-hover:text-sky-700">{t.name}</h3>
                    <PriceBadge tool={t} compact />
                  </div>
                  <p className="mt-1 text-[13px] leading-[1.5] text-slate-500">{t.tagline}</p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      <section id="all-tools" className="space-y-4 scroll-mt-20">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-[19px] font-semibold tracking-[-0.015em] text-slate-900">全部工具</h2>
            <p className="mt-1 text-[13px] text-slate-500">
              可按场景词搜索，例如「微信发不了」「报名照」「苹果照片」。
            </p>
          </div>
          <span className="text-[13px] tabular-nums text-slate-400">{active.length} 款在线可用</span>
        </div>
        <ToolGrid tools={active} filterable />
      </section>

      <section className="grid gap-3 rounded-2xl border border-slate-200/80 bg-white p-6 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { title: "全部工具免费", desc: "无需购买点数或兑换卡密，额度内直接处理" },
          { title: "每日免费额度", desc: "轻量任务和重任务分别限额，避免资源被滥用" },
          { title: "文件自动清理", desc: "任务结束约 24 小时后自动清理，也可立即手动删除" },
          { title: "失败返还额度", desc: "处理失败会返还本次占用的账号额度，可调整后重试" },
        ].map((item) => (
          <div key={item.title}>
            <p className="text-[14px] font-semibold text-slate-800">{item.title}</p>
            <p className="mt-1 text-[13px] leading-[1.55] text-slate-500">{item.desc}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
