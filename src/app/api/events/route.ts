import { NextResponse } from "next/server";
import { clientIp } from "@/lib/auth";
import { getTool } from "@/lib/pricing";
import { rateLimit } from "@/lib/rateLimit";
import {
  CLIENT_EVENTS,
  channelFromRequest,
  trackEvent,
  visitorIdFromRequest,
} from "@/lib/analytics";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const limited = rateLimit(`events:${clientIp(req)}`, 180, 60_000);
  if (!limited.ok) return NextResponse.json({ ok: false }, { status: 429 });

  const body = await req.json().catch(() => null) as {
    event?: unknown;
    tool?: unknown;
    path?: unknown;
    meta?: unknown;
  } | null;
  if (!body || typeof body.event !== "string" || !CLIENT_EVENTS.has(body.event)) {
    return NextResponse.json({ error: "不支持的事件" }, { status: 400 });
  }
  const tool = typeof body.tool === "string" && getTool(body.tool) ? body.tool : null;
  const path = typeof body.path === "string" ? body.path : null;
  if (body.event === "page_view" && (!path || !path.startsWith("/"))) {
    return NextResponse.json({ error: "路径无效" }, { status: 400 });
  }
  if (body.event === "file_selected" && !tool) {
    return NextResponse.json({ error: "工具无效" }, { status: 400 });
  }
  const meta = body.meta && typeof body.meta === "object" && !Array.isArray(body.meta)
    ? body.meta as Record<string, unknown>
    : null;

  await trackEvent({
    event: body.event,
    visitorId: visitorIdFromRequest(req),
    tool,
    path,
    channel: channelFromRequest(req),
    meta,
  });
  return NextResponse.json({ ok: true });
}
