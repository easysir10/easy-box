"use client";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <p className="text-3xl">😵</p>
        <h1 className="mt-3 text-lg font-semibold text-slate-800">页面出了点问题</h1>
        <p className="mt-2 text-sm text-slate-500">
          服务暂时不可用，请稍后重试；若反复出现，欢迎通过「反馈与建议」告诉我们。
        </p>
        {error.digest && (
          <p className="mt-2 text-xs text-slate-400">错误编号：{error.digest}</p>
        )}
        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            onClick={reset}
            className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-sky-700"
          >
            重试
          </button>
          <a
            href="/"
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 transition hover:border-sky-300 hover:text-sky-600"
          >
            回首页
          </a>
        </div>
      </div>
    </div>
  );
}
