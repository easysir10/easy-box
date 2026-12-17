import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import "./globals.css";
import { SITE } from "@/lib/site";
import CardStatus from "@/components/CardStatus";

export const metadata: Metadata = {
  title: `${SITE.name} · 在线工具箱`,
  description: SITE.description,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <header className="sticky top-0 z-10 border-b border-gray-200 bg-white/90 backdrop-blur">
          <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
            <Link href="/" className="text-lg font-bold tracking-tight">
              {SITE.name}
            </Link>
            <CardStatus />
          </div>
        </header>
        <main className="mx-auto max-w-5xl px-4 py-8">{children}</main>
        <footer className="mx-auto max-w-5xl px-4 py-10 text-xs leading-5 text-gray-400">
          <p>· 上传的文件处理完成 24 小时后自动删除 · 任务失败自动退回点数 · 无需注册，卡密即账号</p>
          <p className="mt-1">
            <Link href="/admin" className="hover:underline">
              管理后台
            </Link>
          </p>
        </footer>
      </body>
    </html>
  );
}
