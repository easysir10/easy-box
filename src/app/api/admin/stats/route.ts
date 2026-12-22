import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { statsOverview } from "@/lib/store";
import { getTool } from "@/lib/pricing";
import { dependencies } from "@/lib/readiness";
import { analyticsFunnel } from "@/lib/analytics";

export async function GET(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "未登录" }, { status: 401 });
  const days = Math.min(90, Math.max(1, Math.trunc(Number(new URL(req.url).searchParams.get("days")) || 7)));
  const stats = await statsOverview();
  const byTool = Object.entries(stats.byTool).map(([id, v]) => ({
    id,
    name: getTool(id)?.name ?? id,
    ...v,
  }));
  return NextResponse.json({
    ...stats,
    byTool,
    funnel: await analyticsFunnel(days),
    dependencies: dependencies(),
  });
}
