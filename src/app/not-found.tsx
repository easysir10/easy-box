import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center justify-center rounded-2xl border border-slate-200/80 bg-white px-8 py-16 text-center">
      <span className="rounded-lg bg-sky-50 px-3 py-1 text-xs font-semibold tabular-nums text-sky-600">
        404
      </span>
      <h1 className="mt-4 text-xl font-bold text-slate-900">页面不存在或工具未上线</h1>
      <p className="mt-2 text-sm text-slate-500">
        你访问的工具链接可能已调整，返回首页即可查看全部可用工具。
      </p>
      <Link
        href="/"
        className="mt-6 rounded-lg bg-sky-500 px-5 py-2 text-sm font-medium text-white transition hover:bg-sky-600"
      >
        返回首页
      </Link>
    </div>
  );
}
