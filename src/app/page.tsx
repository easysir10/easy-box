import Link from "next/link";
import { SITE } from "@/lib/site";
import {
  FEATURED_TOOL_IDS,
  formatPrice,
  getTool,
  ONLINE_PURCHASE_ENABLED,
  POINTS_PACKAGES,
  TOOLS,
} from "@/lib/pricing";
import { getXianyuKeyword } from "@/lib/store";
import HomeHero from "@/components/HomeHero";
import ToolGrid from "@/components/ToolGrid";
import ToolIcon, { getCategoryTheme } from "@/components/ToolIcon";
import PriceBadge, { accessAccentClass } from "@/components/PriceBadge";

export const dynamic = "force-dynamic";

export default async function Home() {
  const active = TOOLS.filter((t) => t.enabled);
  const featured = FEATURED_TOOL_IDS.map((id) => getTool(id)).filter((t) => t?.enabled);
  const keyword = await getXianyuKeyword();

  return (
    <div className="space-y-12">
      <HomeHero siteName={SITE.name} keyword={keyword} />

      <section className="space-y-4">
        <div>
          <h2 className="text-[19px] font-semibold tracking-[-0.015em] text-slate-900">常用工具</h2>
          <p className="mt-1 text-[13px] text-slate-500">先看效果再决定是否付费；免费工具无需注册即可试用。</p>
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
          { title: "文件 24 小时后清理", desc: "也可在任务完成后立即删除服务器文件" },
          { title: "失败自动退点", desc: "处理失败不会留下错误扣费" },
          { title: "免费先试用", desc: "免费工具和 AI 预览可不登录使用" },
          { title: "卡密免注册", desc: "闲鱼购买后，在工具页直接兑换" },
        ].map((item) => (
          <div key={item.title}>
            <p className="text-[14px] font-semibold text-slate-800">{item.title}</p>
            <p className="mt-1 text-[13px] leading-[1.55] text-slate-500">{item.desc}</p>
          </div>
        ))}
      </section>

      <section className="space-y-5">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[19px] font-semibold tracking-[-0.015em] text-slate-900">点数套餐</h2>
          <span className="text-[13px] text-slate-400">
            {ONLINE_PURCHASE_ENABLED ? "全站工具通用 · 点数长期有效" : "面值与闲鱼卡密一一对应 · 兑换后长期有效"}
          </span>
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {POINTS_PACKAGES.map((pkg) => (
            <div
              key={pkg.id}
              className={`rounded-2xl border p-6 ${pkg.recommended ? "border-sky-300 bg-sky-50/40" : "border-slate-200/80 bg-white"}`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h3 className="text-[16px] font-semibold text-slate-900">{pkg.name}</h3>
                  {pkg.recommended && (
                    <span className="rounded-md bg-sky-500 px-2 py-0.5 text-[11.5px] font-medium text-white">推荐</span>
                  )}
                </div>
                <span className="text-[12.5px] text-slate-400">{pkg.perPoint}</span>
              </div>
              <div className="mt-4 flex items-baseline gap-1.5">
                <span className="text-[32px] font-bold leading-none tracking-[-0.03em] tabular-nums text-slate-900">
                  {pkg.points}
                </span>
                <span className="text-[14px] text-slate-500">点</span>
                <span className="ml-auto rounded-lg bg-slate-100/90 px-2.5 py-1 text-[13px] font-medium text-slate-700">
                  {formatPrice(pkg.priceCents)}
                </span>
              </div>
              <p className="mt-3.5 text-[13.5px] leading-[1.6] text-slate-500">{pkg.tagline}</p>
              <Link
                href="/recharge"
                className="mt-5 inline-flex h-10 w-full items-center justify-center rounded-xl bg-sky-500 text-[13.5px] font-semibold text-white transition hover:bg-sky-600"
              >
                {ONLINE_PURCHASE_ENABLED ? "立即购买" : "凭卡密兑换"}
              </Link>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
