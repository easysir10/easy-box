"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** 全站右下角悬浮反馈入口；已在反馈页时不再显示 */
export default function FeedbackFab() {
  const pathname = usePathname();
  if (pathname.startsWith("/feedback")) return null;

  return (
    <Link
      href="/feedback"
      title="反馈问题或建议"
      className="fixed bottom-6 right-5 z-40 flex h-11 items-center gap-2 rounded-full bg-sky-500 px-4.5 text-[13.5px] font-semibold text-white shadow-lg shadow-sky-500/25 transition hover:bg-sky-600 hover:shadow-sky-600/30 sm:bottom-8 sm:right-8"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-4.5 w-4.5"
      >
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
      反馈 / 建议
    </Link>
  );
}
