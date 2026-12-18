import { NextResponse } from "next/server";
import { queryOne } from "@/lib/db";

export const dynamic = "force-dynamic";

/** 健康检查：供监控探活与反代健康检测使用，检查数据库连通性 */
export async function GET() {
  try {
    await queryOne("SELECT 1 AS ok");
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
