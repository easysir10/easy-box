import type { Metadata } from "next";
import Link from "next/link";
import { getTool } from "@/lib/pricing";
import { SCENARIOS, scenarioToolHref } from "@/lib/scenarios";
import { SITE, SITE_URL } from "@/lib/site";
import ToolIcon, { getCategoryTheme } from "@/components/ToolIcon";
import PriceBadge from "@/components/PriceBadge";

export const metadata: Metadata = {
  title: `使用场景 · ${SITE.name}`,
  description: "按真实需求找到合适的文件处理工具：报名照压缩、证件照换底、商品白底图、视频与 PDF 压缩、PDF 转图片等。",
  alternates: { canonical: `${SITE_URL}/solutions` },
};

export default function SolutionsPage() {
  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-slate-200/80 bg-white px-6 py-7 sm:px-9 sm:py-8">
        <p className="text-[13px] font-medium text-sky-700">按需求找工具</p>
        <h1 className="mt-2 text-[28px] font-bold leading-[1.2] tracking-[-0.03em] text-slate-900 sm:text-[34px]">
          常见文件处理场景
        </h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-[1.7] text-slate-500">
          每个场景都直达真实工具，并预先填好常用参数。参数仍可在工具页调整，不绑定固定套餐。
        </p>
      </section>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {SCENARIOS.map((scenario) => {
          const tool = getTool(scenario.toolId);
          if (!tool?.enabled) return null;
          const theme = getCategoryTheme(tool.category);
          return (
            <Link
              key={scenario.slug}
              href={`/solutions/${scenario.slug}`}
              className="group flex flex-col rounded-2xl border border-slate-200/80 bg-white p-5 transition hover:-translate-y-0.5 hover:border-sky-300 hover:shadow-sm"
            >
              <div className="flex items-start justify-between gap-3">
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${theme.iconBg} ${theme.iconText}`}>
                  <ToolIcon id={tool.id} className="h-5 w-5" />
                </span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11.5px] text-slate-500">{scenario.badge}</span>
              </div>
              <h2 className="mt-4 text-[16px] font-semibold leading-[1.45] text-slate-900 group-hover:text-sky-700">
                {scenario.title}
              </h2>
              <p className="mt-2 flex-1 text-[13px] leading-[1.65] text-slate-500">{scenario.summary}</p>
              <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3.5">
                <span className="text-[13px] font-medium text-sky-700">{tool.name}</span>
                <PriceBadge tool={tool} compact />
              </div>
            </Link>
          );
        })}
      </div>

      <section className="rounded-2xl border border-slate-200/80 bg-white p-6">
        <h2 className="text-[15px] font-semibold text-slate-900">没有找到对应场景？</h2>
        <p className="mt-1 text-[13px] text-slate-500">直接搜索全部在线工具，或到场景页内选择已填好参数的入口。</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link href="/" className="inline-flex h-10 items-center rounded-xl bg-sky-500 px-5 text-[13.5px] font-semibold text-white hover:bg-sky-600">
            查看全部工具
          </Link>
          <Link href={scenarioToolHref({ toolId: "image-shrink", preset: { targetKB: "50" } })}
            className="inline-flex h-10 items-center rounded-xl border border-slate-200 px-5 text-[13.5px] font-medium text-slate-700 hover:border-sky-300">
            报名照压缩到 50KB
          </Link>
        </div>
      </section>
    </div>
  );
}
