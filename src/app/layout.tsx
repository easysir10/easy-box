import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { SITE } from "@/lib/site";
import BrandLogo from "@/components/BrandLogo";
import UserStatus from "@/components/UserStatus";
import FeedbackFab from "@/components/FeedbackFab";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans-latin",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono-code",
  display: "swap",
});

export const metadata: Metadata = {
  title: `${SITE.name} · 在线工具箱`,
  description: SITE.description,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN" className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}>
      <body className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
        <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
          <div className="mx-auto flex min-h-16 max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-2.5 sm:px-8">
            <Link href="/" className="transition-opacity hover:opacity-85">
              <BrandLogo />
            </Link>

            <UserStatus />
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-5 py-9 sm:px-8 sm:py-12">
          {children}
        </main>

        <FeedbackFab />
        <footer className="mt-16 border-t border-slate-200/70 bg-white">
          <div className="mx-auto flex max-w-7xl flex-col gap-3 px-5 py-7 text-[13px] text-slate-400 sm:flex-row sm:items-center sm:justify-between sm:px-8">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5">
              <span>文件 24 小时后自动销毁</span>
              <span>任务失败自动退回点数</span>
              <span>注册即送免费点数</span>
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
