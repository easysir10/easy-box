import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import "./globals.css";
import { SITE } from "@/lib/site";
import BrandLogo from "@/components/BrandLogo";
import UserStatus from "@/components/UserStatus";
import FeedbackFab from "@/components/FeedbackFab";
import AnalyticsTracker from "@/components/AnalyticsTracker";

export const metadata: Metadata = {
  title: `${SITE.name} · 在线工具箱`,
  description: SITE.description,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
        <AnalyticsTracker />
        <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
          <div className="mx-auto flex min-h-16 max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-2.5 sm:px-8">
            <Link href="/" className="transition-opacity hover:opacity-85">
              <BrandLogo />
            </Link>

            <UserStatus />
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-5 py-9 pb-24 sm:px-8 sm:py-12">
          {children}
        </main>

        <FeedbackFab />
        <footer className="mt-16 border-t border-slate-200/70 bg-white">
          <div className="mx-auto flex max-w-7xl flex-col gap-3 px-5 py-7 text-[13px] text-slate-400 sm:flex-row sm:items-center sm:justify-between sm:px-8">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5">
              <span>文件 24 小时后自动销毁</span>
              <span>任务失败自动退回点数</span>
              <span>免费工具可不登录试用</span>
              <Link href="/tasks" className="transition-colors hover:text-sky-600">
                任务中心
              </Link>
              <Link href="/solutions" className="transition-colors hover:text-sky-600">
                使用场景
              </Link>
            </div>
            <div className="flex items-center gap-5">
              <Link
                href="/feedback"
                className="transition-colors hover:text-sky-600"
              >
                反馈与建议
              </Link>
              <span>© {new Date().getFullYear()} {SITE.name}</span>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
