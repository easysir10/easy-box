import Link from "next/link";
import { SITE } from "@/lib/site";
import { formatPrice, ONLINE_PURCHASE_ENABLED, POINTS_PACKAGES, TOOLS } from "@/lib/pricing";
import { getSignupBonusPoints, getTaskBonusPoints, getXianyuKeyword } from "@/lib/store";
import ToolGrid from "@/components/ToolGrid";

export const dynamic = "force-dynamic";

export default async function Home() {
  const active = TOOLS.filter((t) => t.enabled);
  const future = TOOLS.filter((t) => !t.enabled);
  const signupBonus = await getSignupBonusPoints();
  const taskBonus = await getTaskBonusPoints();
  const keyword = await getXianyuKeyword();

  return (
    <div className="space-y-14">
      {/* Minimalist Hero & 3-Step Guide */}
      <section className="rounded-2xl border border-slate-200/80 bg-white px-7 py-8 sm:px-10 sm:py-10">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="text-[28px] font-bold leading-[1.2] tracking-[-0.03em] text-slate-900 sm:text-[34px]">
              {SITE.name === "EasyBox" ? (
                <>
                  Easy<span className="text-sky-600">Box</span>
                </>
              ) : (
                SITE.name
              )}
              <span className="ml-3 text-[18px] font-medium tracking-normal text-slate-400 sm:text-[20px]">
                在线工具箱
              </span>
            </h1>
            <p className="mt-3 max-w-2xl text-[15px] leading-[1.7] text-slate-500">
              {SITE.description}。注册即送 <b className="text-sky-600">{signupBonus}</b>{" "}
              点{taskBonus > 0 ? (
                <>
                  ，首次提交时扣点的任务成功再送 <b className="text-emerald-600">{taskBonus}</b> 点
                </>
              ) : null}
              ；闲鱼购买的卡密无需注册，输入卡密即可直接使用。处理完成 24 小时后自动清理，失败自动退点。
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-start gap-3 self-start lg:items-end lg:self-auto">
            <span className="rounded-full border border-sky-200/70 bg-sky-50 px-3.5 py-1.5 text-[12.5px] font-medium text-sky-700">
              {ONLINE_PURCHASE_ENABLED
                ? `注册送 ${signupBonus} 点 · 在线购买或闲鱼卡密充值`
                : `注册送 ${signupBonus} 点 · 闲鱼购买卡密，站内兑换`}
            </span>
            <Link
              href="/recharge"
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-sky-500 px-6 text-[14px] font-semibold text-white transition hover:bg-sky-600"
            >
              {ONLINE_PURCHASE_ENABLED ? "充值 / 兑换卡密" : "兑换卡密"}
              <span className="rounded-md bg-white/20 px-1.5 py-0.5 text-[11px] font-medium">无需注册</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4">
                <path d="M5 12h14m-6-6 6 6-6 6" />
              </svg>
            </Link>
          </div>
        </div>

        <ol className="mt-8 grid gap-5 border-t border-slate-100 pt-7 sm:grid-cols-3">
          {[
            { step: "01", title: "注册账号", desc: `注册即送 ${signupBonus} 点；已购卡密可免注册，输卡密直接用` },
            {
              step: "02",
              title: ONLINE_PURCHASE_ENABLED ? "充值点数" : "购买 / 兑换卡密",
              desc: ONLINE_PURCHASE_ENABLED
                ? "网站在线购买，或兑换闲鱼购买的卡密"
                : `闲鱼搜索「${keyword || SITE.name + "卡密"}」拍下自动发货，到充值页输入卡密秒到账`,
            },
            { step: "03", title: "选择使用", desc: "上传文件按次扣点，失败自动退回" },
          ].map((item) => (
            <li key={item.step} className="flex items-start gap-3.5">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-[12px] font-semibold tabular-nums text-sky-600">
                {item.step}
              </span>
              <div className="min-w-0">
                <p className="text-[14.5px] font-semibold text-slate-800">{item.title}</p>
                <p className="mt-1 text-[13px] leading-[1.55] text-slate-500">{item.desc}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* Active Tools */}
      <section className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-[19px] font-semibold tracking-[-0.015em] text-slate-900">
              全部工具
            </h2>
            <p className="mt-1 text-[13px] text-slate-500">
              按分类浏览；绿色免费可直接下载，琥珀色可先预览，蓝色按次扣点。
            </p>
          </div>
          <span className="text-[13px] tabular-nums text-slate-400">
            {active.length} 款在线可用
          </span>
        </div>
        <ToolGrid tools={active} filterable />
      </section>

      {/* Points Packages：面值与闲鱼卡密一一对应，无论是否开在线购买都展示具体信息 */}
      <section className="space-y-5">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[19px] font-semibold tracking-[-0.015em] text-slate-900">
            点数套餐
          </h2>
          <span className="text-[13px] text-slate-400">
            {ONLINE_PURCHASE_ENABLED
              ? "全站工具通用 · 点数长期有效"
              : "面值与闲鱼卡密一一对应 · 兑换后长期有效"}
          </span>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {POINTS_PACKAGES.map((pkg) => (
            <div
              key={pkg.id}
              className={`rounded-2xl border p-6 ${
                pkg.recommended
                  ? "border-sky-300 bg-sky-50/40"
                  : "border-slate-200/80 bg-white"
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h3 className="text-[16px] font-semibold text-slate-900">{pkg.name}</h3>
                  {pkg.recommended && (
                    <span className="rounded-md bg-sky-500 px-2 py-0.5 text-[11.5px] font-medium text-white">
                      推荐
                    </span>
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
              <p className="mt-3.5 text-[13.5px] leading-[1.6] text-slate-500">
                {pkg.tagline}
              </p>
              <Link
                href="/recharge"
                className="mt-5 inline-flex h-10 w-full items-center justify-center rounded-xl bg-sky-500 text-[13.5px] font-semibold text-white transition hover:bg-sky-600"
              >
                {ONLINE_PURCHASE_ENABLED ? "立即购买" : "凭卡密兑换"}
              </Link>
            </div>
          ))}
        </div>

        {!ONLINE_PURCHASE_ENABLED && (
          <div className="flex flex-col gap-2.5 rounded-2xl border border-sky-200/70 bg-sky-50/50 px-5 py-4 text-[13.5px] text-slate-600 sm:flex-row sm:items-center sm:justify-between">
            <p className="leading-[1.6]">
              购买方式：闲鱼搜索「<b className="text-sky-700">{keyword || `${SITE.name}卡密`}</b>
              」拍下自动发货 → 复制卡密 →{" "}
              <Link href="/recharge" className="font-medium text-sky-600 hover:underline">
                充值页
              </Link>{" "}
              粘贴即到账，<b>无需注册</b>。视频压缩每次 2 点，视频字幕解锁 4 点。
            </p>
            <Link
              href="/recharge"
              className="inline-flex h-9 shrink-0 items-center self-start gap-1.5 rounded-lg bg-sky-500 px-4 text-[13px] font-semibold text-white transition hover:bg-sky-600 sm:self-auto"
            >
              去兑换卡密
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-3.5 w-3.5">
                <path d="M5 12h14m-6-6 6 6-6 6" />
              </svg>
            </Link>
          </div>
        )}
      </section>

      {/* Coming Soon */}
      {future.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-slate-700">
              即将上线
            </h2>
            <span className="text-[13px] text-slate-400">后续更新免费，账户点数通用</span>
          </div>
          <ToolGrid tools={future} />
        </section>
      )}
    </div>
  );
}
