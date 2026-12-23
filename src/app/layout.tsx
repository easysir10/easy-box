import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import "./globals.css";
import { SITE, SITE_URL } from "@/lib/site";
import BrandLogo from "@/components/BrandLogo";
import UserStatus from "@/components/UserStatus";
import FeedbackFab from "@/components/FeedbackFab";
import AnalyticsTracker from "@/components/AnalyticsTracker";

const googleVerification = process.env.GOOGLE_SITE_VERIFICATION?.trim();
const bingVerification = process.env.BING_SITE_VERIFICATION?.trim();
const baiduVerification = process.env.BAIDU_SITE_VERIFICATION?.trim();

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
  verification: {
    ...(googleVerification ? { google: googleVerification } : {}),
    ...(bingVerification || baiduVerification
      ? {
          other: {
            ...(bingVerification ? { "msvalidate.01": bingVerification } : {}),
            ...(baiduVerification ? { "baidu-site-verification": baiduVerification } : {}),
          },
        }
      : {}),
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
        <AnalyticsTracker />
        <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
          <div className="mx-auto flex min-h-16 max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-2.5 sm:px-8">
            <div className="flex min-w-0 items-center gap-2.5 sm:gap-4">
              <Link href="/" className="shrink-0 transition-opacity hover:opacity-85">
                <BrandLogo />
              </Link>
              <a
                href={SITE.sourceUrl}
                target="_blank"
                rel="noreferrer"
                title="在 GitHub 查看 EasyBox 源代码"
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-2.5 text-[12.5px] font-semibold text-sky-700 transition hover:border-sky-300 hover:bg-sky-100"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
                  <path d="m8 9-3 3 3 3M16 9l3 3-3 3M14 5l-4 14" />
                </svg>
                <span className="sm:hidden">源码</span>
                <span className="hidden sm:inline">GitHub 源码</span>
              </a>
            </div>

            <UserStatus />
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-5 py-9 pb-24 sm:px-8 sm:py-12">
          {children}
        </main>

        <FeedbackFab />
        <footer className="mt-16 border-t border-slate-200/70 bg-white">
          <div className="mx-auto flex max-w-7xl flex-col gap-5 px-5 py-8 sm:px-8 md:flex-row md:items-center md:justify-between">
            <div className="space-y-1.5">
              <Link href="/" className="inline-flex transition-opacity hover:opacity-85">
                <BrandLogo />
              </Link>
              <p className="text-[12.5px] text-slate-400">免费开源在线文件处理工具箱</p>
            </div>

            <nav aria-label="页脚导航" className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-slate-500">
              <Link href="/solutions" className="transition-colors hover:text-sky-700">使用场景</Link>
              <Link href="/tasks" className="transition-colors hover:text-sky-700">任务中心</Link>
              <Link href="/about" className="transition-colors hover:text-sky-700">关于项目</Link>
              <Link href="/privacy" className="transition-colors hover:text-sky-700">隐私政策</Link>
              <Link href="/terms" className="transition-colors hover:text-sky-700">服务条款</Link>
              <Link href="/feedback" className="transition-colors hover:text-sky-700">反馈建议</Link>
            </nav>

            <p className="text-[12.5px] text-slate-400">© {new Date().getFullYear()} {SITE.name}</p>
          </div>
        </footer>
      </body>
    </html>
  );
}
