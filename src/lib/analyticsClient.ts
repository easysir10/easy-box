function readCookie(name: string): string | null {
  for (const part of document.cookie.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=") || null;
  }
  return null;
}

function writeCookie(name: string, value: string) {
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=31536000; SameSite=Lax`;
}

export function ensureAnalyticsIdentity(search = ""): string | null {
  if (typeof window === "undefined") return null;
  let visitorId: string | null = null;
  try {
    visitorId = readCookie("eb_vid");
    if (!visitorId || !/^[A-Za-z0-9_-]{8,64}$/.test(visitorId)) {
      visitorId = (crypto.randomUUID?.() || `${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`)
        .replace(/[^A-Za-z0-9_-]/g, "")
        .slice(0, 64);
      writeCookie("eb_vid", visitorId);
    }
    const ref = new URLSearchParams(search).get("ref");
    if (ref) {
      const channel = ref.replace(/[\x00-\x1f\x7f]/g, "").trim().slice(0, 32);
      if (channel) writeCookie("eb_ch", channel);
    }
  } catch {
    // 禁用 Cookie 时依然可以处理文件，只放弃归因。
  }
  return visitorId;
}

export function trackClientEvent(
  event: "page_view" | "file_selected",
  payload: { path?: string; tool?: string; meta?: Record<string, unknown> } = {}
) {
  if (typeof window === "undefined") return;
  ensureAnalyticsIdentity();
  void fetch("/api/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      event,
      path: payload.path ?? window.location.pathname,
      tool: payload.tool,
      meta: payload.meta,
    }),
    keepalive: true,
  }).catch(() => {
    // 统计请求失败不影响工具使用。
  });
}
