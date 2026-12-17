import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { listOrders } from "@/lib/store";

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "未登录" }, { status: 401 });
  const orders = await listOrders(200);
  return NextResponse.json({
    orders: orders.map((o) => ({
      orderNo: o.orderNo,
      userId: o.userId,
      packageId: o.packageId,
      points: o.points,
      amountCents: o.amountCents,
      status: o.status,
      provider: o.provider,
      createdAt: o.createdAt,
      paidAt: o.paidAt,
    })),
  });
}
