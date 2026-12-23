import Link from "next/link";
import FeedbackClient from "@/components/FeedbackClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "反馈与建议",
  robots: { index: false, follow: false },
};

export default function FeedbackPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[24px] font-bold tracking-[-0.02em] text-slate-900">反馈与建议</h1>
          <p className="mt-1.5 text-[14px] text-slate-500">
            工具出问题或遇到 bug 在这里反馈，核实后会尽快处理；对网站和新工具的想法也欢迎告诉我们
          </p>
        </div>
        <Link
          href="/"
          className="inline-flex h-9 items-center self-start rounded-lg border border-slate-200 bg-white px-3.5 text-[13px] font-medium text-slate-600 transition hover:border-sky-300 hover:text-sky-700"
        >
          返回工具列表
        </Link>
      </div>
      <FeedbackClient />
    </div>
  );
}
