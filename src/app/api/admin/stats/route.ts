import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { statsOverview } from "@/lib/store";
import { getTool } from "@/lib/pricing";
import { dependencies } from "@/lib/readiness";

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "未登录" }, { status: 401 });
  const stats = await statsOverview();
  const byTool = Object.entries(stats.byTool).map(([id, v]) => ({
    id,
    name: getTool(id)?.name ?? id,
    ...v,
  }));
  return NextResponse.json({ ...stats, byTool, dependencies: dependencies() });
}
