import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { listJobs } from "@/lib/store";
import { getTool } from "@/lib/pricing";

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "未登录" }, { status: 401 });
  const jobs = await listJobs(50);
  return NextResponse.json({
    jobs: jobs.map((j) => ({
      id: j.id.slice(0, 8),
      tool: getTool(j.tool)?.name ?? j.tool,
      status: j.status,
      cost: j.cost,
      files: j.files.length,
      createdAt: j.createdAt,
      error: j.error,
    })),
  });
}
