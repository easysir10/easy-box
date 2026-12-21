import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTool, TOOLS } from "@/lib/pricing";
import { SITE } from "@/lib/site";
import ToolRunner from "@/components/ToolRunner";
import ToolIcon, { getCategoryTheme } from "@/components/ToolIcon";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tool: string }>;
}): Promise<Metadata> {
  const { tool: id } = await params;
  const tool = getTool(id);
  if (!tool) return { title: SITE.name };
  return {
    title: `${tool.name} · ${SITE.name}`,
    description: tool.desc,
  };
}

export default async function ToolPage({
  params,
}: {
  params: Promise<{ tool: string }>;
}) {
  const { tool: id } = await params;
  const tool = getTool(id);
  if (!tool || !tool.enabled) notFound();

  const related = TOOLS.filter((t) => t.enabled && t.id !== tool.id)
    .sort((a, b) => (a.category === tool.category ? -1 : b.category === tool.category ? 1 : 0))
    .slice(0, 3);

  return (
    <div className="space-y-10">
      <ToolRunner tool={tool} />

      {related.length > 0 && (
        <section className="space-y-3 border-t border-slate-200/70 pt-8">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-700">
              其他工具（同卡密点数通用）
            </h2>
            <Link
              href="/"
              className="text-xs font-medium text-sky-600 hover:text-sky-700 hover:underline"
            >
              全部工具 →
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {related.map((t) => {
              const theme = getCategoryTheme(t.category);
              return (
                <Link
                  key={t.id}
                  href={`/tools/${t.id}`}
                  className="group flex items-center gap-3 rounded-xl border border-slate-200/80 bg-white p-3.5 transition hover:border-sky-300 hover:bg-sky-50/20"
                >
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${theme.iconBg} ${theme.iconText}`}
                  >
                    <ToolIcon id={t.id} className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-medium text-slate-800 group-hover:text-sky-600">
                        {t.name}
                      </p>
                      <span
                        className={`shrink-0 text-xs tabular-nums ${
                          t.previewFree || t.cost === 0 ? "text-emerald-600" : "text-sky-600"
                        }`}
                      >
                        {t.previewFree ? "预览免费" : t.cost === 0 ? "免费" : `${t.cost} 点`}
                      </span>
                    </div>
                    <p className="truncate text-xs text-slate-400">{t.tagline}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
