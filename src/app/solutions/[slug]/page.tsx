import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTool } from "@/lib/pricing";
import { SCENARIOS, getScenario, scenarioToolHref } from "@/lib/scenarios";
import { SITE, SITE_URL } from "@/lib/site";
import ToolIcon, { getCategoryTheme } from "@/components/ToolIcon";
import PriceBadge from "@/components/PriceBadge";

export const dynamicParams = false;

export function generateStaticParams() {
  return SCENARIOS.map((scenario) => ({ slug: scenario.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const scenario = getScenario(slug);
  if (!scenario) return { title: SITE.name };
  const canonical = `${SITE_URL}/solutions/${scenario.slug}`;
  return {
    title: `${scenario.title} · ${SITE.name}`,
    description: scenario.description,
    keywords: scenario.keywords,
    alternates: { canonical },
    openGraph: {
      title: scenario.title,
      description: scenario.description,
      url: canonical,
      type: "website",
      locale: "zh_CN",
    },
  };
}

export default async function ScenarioPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const scenario = getScenario(slug);
  if (!scenario) notFound();
  const tool = getTool(scenario.toolId);
  if (!tool?.enabled) notFound();

  const theme = getCategoryTheme(tool.category);
  const href = scenarioToolHref(scenario);
  const presetRows = Object.entries(scenario.preset).flatMap(([key, value]) => {
    const param = tool.params.find((p) => p.key === key);
    if (!param) return [];
    const option = param.options?.find((o) => String(o.value) === String(value));
    return [{ label: param.label, value: option?.label ?? String(value) }];
  });
  const related = SCENARIOS
    .filter((s) => s.slug !== scenario.slug && (s.toolId === scenario.toolId || getTool(s.toolId)?.category === tool.category))
    .slice(0, 4);
  const canonical = `${SITE_URL}/solutions/${scenario.slug}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebApplication",
        name: tool.name,
        description: scenario.description,
        url: canonical,
        applicationCategory: "UtilitiesApplication",
        operatingSystem: "Any",
        inLanguage: "zh-CN",
      },
      {
        "@type": "FAQPage",
        mainEntity: scenario.faqs.map((faq) => ({
          "@type": "Question",
          name: faq.q,
          acceptedAnswer: { "@type": "Answer", text: faq.a },
        })),
      },
    ],
  };

  return (
    <div className="space-y-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />

      <nav aria-label="面包屑" className="flex flex-wrap items-center gap-2 text-[13px] text-slate-400">
        <Link href="/" className="hover:text-sky-700">首页</Link>
        <span>/</span>
        <Link href="/solutions" className="hover:text-sky-700">使用场景</Link>
        <span>/</span>
        <span className="text-slate-500">{scenario.badge}</span>
      </nav>

      <section className="rounded-2xl border border-slate-200/80 bg-white px-6 py-7 sm:px-9 sm:py-9">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="min-w-0 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center gap-2 rounded-lg px-2.5 py-1 text-[12.5px] font-medium ${theme.iconBg} ${theme.iconText}`}>
                <ToolIcon id={tool.id} className="h-4 w-4" />
                {scenario.badge}
              </span>
              <PriceBadge tool={tool} compact />
            </div>
            <h1 className="mt-4 text-[28px] font-bold leading-[1.25] tracking-[-0.03em] text-slate-900 sm:text-[35px]">
              {scenario.heading}
            </h1>
            <p className="mt-3 text-[15.5px] leading-[1.75] text-slate-600">{scenario.summary}</p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link
                href={href}
                className="inline-flex h-11 items-center rounded-xl bg-sky-600 px-6 text-[14px] font-semibold text-white transition hover:bg-sky-700"
              >
                直接使用「{tool.name}」
              </Link>
              <Link href="/solutions" className="inline-flex h-11 items-center px-2 text-[13.5px] font-medium text-sky-700 hover:underline">
                查看其他场景
              </Link>
            </div>
          </div>
          <div className="w-full rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 sm:w-72">
            <p className="text-[12.5px] font-semibold text-slate-700">进入工具后的预设</p>
            {presetRows.length > 0 ? (
              <dl className="mt-3 space-y-2.5">
                {presetRows.map((row) => (
                  <div key={row.label} className="flex items-start justify-between gap-3 text-[12.5px]">
                    <dt className="text-slate-500">{row.label}</dt>
                    <dd className="text-right font-medium text-slate-800">{row.value}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="mt-3 text-[12.5px] leading-5 text-slate-500">无需额外参数，上传文件即可开始。</p>
            )}
            <p className="mt-3 border-t border-slate-200 pt-3 text-[11.5px] leading-5 text-slate-400">
              这些只是默认值，进入后仍可自由修改；实际扣费以工具页展示为准。
            </p>
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 sm:p-7 lg:col-span-2">
          <h2 className="text-[18px] font-semibold text-slate-900">操作步骤</h2>
          <ol className="mt-5 space-y-5">
            {scenario.steps.map((step, index) => (
              <li key={step.title} className="flex gap-4">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sky-50 text-[13px] font-semibold tabular-nums text-sky-700">
                  {index + 1}
                </span>
                <div>
                  <h3 className="text-[14.5px] font-semibold text-slate-800">{step.title}</h3>
                  <p className="mt-1 text-[13.5px] leading-[1.7] text-slate-500">{step.desc}</p>
                </div>
              </li>
            ))}
          </ol>
          <Link
            href={href}
            className="mt-7 inline-flex h-11 items-center rounded-xl bg-sky-600 px-6 text-[14px] font-semibold text-white transition hover:bg-sky-700"
          >
            打开工具并应用预设
          </Link>
        </section>

        <aside className="rounded-2xl border border-amber-200/80 bg-amber-50/50 p-6">
          <h2 className="text-[15px] font-semibold text-amber-950">使用前留意</h2>
          <ul className="mt-4 space-y-3">
            {scenario.notes.map((note) => (
              <li key={note} className="flex gap-2.5 text-[13px] leading-[1.7] text-amber-950/80">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                <span>{note}</span>
              </li>
            ))}
          </ul>
        </aside>
      </div>

      <section className="rounded-2xl border border-slate-200/80 bg-white p-6 sm:p-7">
        <h2 className="text-[18px] font-semibold text-slate-900">常见问题</h2>
        <div className="mt-4 divide-y divide-slate-100">
          {scenario.faqs.map((faq) => (
            <details key={faq.q} className="group py-4">
              <summary className="cursor-pointer list-none pr-6 text-[14px] font-medium text-slate-800 marker:hidden">
                {faq.q}
              </summary>
              <p className="mt-2.5 text-[13.5px] leading-[1.75] text-slate-500">{faq.a}</p>
            </details>
          ))}
        </div>
      </section>

      {related.length > 0 && (
        <section className="space-y-3 border-t border-slate-200/80 pt-8">
          <h2 className="text-[16px] font-semibold text-slate-900">相关场景</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {related.map((item) => (
              <Link
                key={item.slug}
                href={`/solutions/${item.slug}`}
                className="rounded-xl border border-slate-200/80 bg-white p-4 transition hover:border-sky-300"
              >
                <span className="text-[12px] text-sky-700">{item.badge}</span>
                <p className="mt-1.5 text-[14px] font-semibold leading-[1.5] text-slate-800">{item.title}</p>
                <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-[1.6] text-slate-500">{item.summary}</p>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
