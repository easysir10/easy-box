"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { ensureAnalyticsIdentity, trackClientEvent } from "@/lib/analyticsClient";

let lastSignature = "";

export default function AnalyticsTracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname) return;
    const signature = `${pathname}${window.location.search}`;
    if (signature === lastSignature) return;
    lastSignature = signature;
    ensureAnalyticsIdentity(window.location.search);
    const tool = pathname.match(/^\/tools\/([^/]+)/)?.[1];
    trackClientEvent("page_view", { path: pathname, tool });
  }, [pathname]);

  return null;
}
