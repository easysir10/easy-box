import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import "./globals.css";
import { SITE, SITE_URL } from "@/lib/site";
import BrandLogo from "@/components/BrandLogo";
import UserStatus from "@/components/UserStatus";
import FeedbackFab from "@/components/FeedbackFab";
import AnalyticsTracker from "@/components/AnalyticsTracker";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE.name} · 免费在线文件处理工具箱`,
    template: `%s · ${SITE.name}`,
  },
  description: SITE.description,
  applicationName: SITE.name,
  openGraph: {
    type: "website",
    locale: "zh_CN",
    url: SITE_URL,
    siteName: SITE.name,
    title: `${SITE.name} · 免费在线文件处理工具箱`,
    description: SITE.description,
    images: [{
      url: "/og-image.png",
      width: 1280,
      height: 640,
      alt: `${SITE.name}：视频、PDF、图片、OCR、字幕与 Office 转换工具`,
    }],
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE.name} · 免费在线文件处理工具箱`,
    description: SITE.description,
    images: ["/og-image.png"],
  },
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
              <span>任务结束约 24 小时后自动清理文件</span>
              <span>全部工具免费 · 每日有额度</span>
              <span>失败返还账号额度</span>
              <Link href="/tasks" className="transition-colors hover:text-sky-600">
                任务中心
              </Link>
              <Link href="/solutions" className="transition-colors hover:text-sky-600">
                使用场景
              </Link>
              <Link href="/about" className="transition-colors hover:text-sky-600">
                关于项目
              </Link>
              <Link href="/privacy" className="transition-colors hover:text-sky-600">
                隐私政策
              </Link>
              <Link href="/terms" className="transition-colors hover:text-sky-600">
                服务条款
              </Link>
            </div>
            <div className="flex flex-wrap items-center gap-5">
              <Link
                href="/feedback"
                className="transition-colors hover:text-sky-600"
              >
                反馈与建议
              </Link>
              <a href={SITE.sourceUrl} target="_blank" rel="noreferrer" className="transition-colors hover:text-sky-600">
                源代码
              </a>
              <span>© {new Date().getFullYear()} {SITE.name} · {SITE.operator}</span>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
