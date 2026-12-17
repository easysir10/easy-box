import Link from "next/link";
import type { ToolDef } from "@/lib/pricing";

export default function ToolGrid({ tools }: { tools: ToolDef[] }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {tools.map((t) =>
        t.enabled ? (
          <Link
            key={t.id}
            href={`/tools/${t.id}`}
            className="group rounded-xl border border-gray-200 bg-white p-5 transition hover:-translate-y-0.5 hover:border-amber-300 hover:shadow-md"
          >
            <div className="flex items-start justify-between">
              <span className="text-3xl">{t.emoji}</span>
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-600">
                {t.cost} 点/次
              </span>
            </div>
            <h3 className="mt-3 font-semibold group-hover:text-amber-600">{t.name}</h3>
            <p className="mt-0.5 text-sm text-gray-500">{t.tagline}</p>
          </Link>
        ) : (
          <div key={t.id} className="rounded-xl border border-dashed border-gray-200 bg-gray-50 p-5 opacity-60">
            <div className="flex items-start justify-between">
              <span className="text-3xl grayscale">{t.emoji}</span>
              <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-400">敬请期待</span>
            </div>
            <h3 className="mt-3 font-semibold text-gray-500">{t.name}</h3>
            <p className="mt-0.5 text-sm text-gray-400">{t.tagline}</p>
          </div>
        )
      )}
    </div>
  );
}
