import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { getPayProvider } from "@/lib/payment";
import { getOrder } from "@/lib/store";

export async function GET(_req: Request, { params }: { params: Promise<{ orderNo: string }> }) {
  const { orderNo } = await params;
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const order = await getOrder(orderNo);
  if (!order || order.userId !== user.id) return NextResponse.json({ error: "订单不存在" }, { status: 404 });
  return NextResponse.json({
    orderNo: order.orderNo,
    points: order.points,
    amountCents: order.amountCents,
    status: order.status,
    provider: order.provider,
    createdAt: order.createdAt,
    paidAt: order.paidAt,
    mock: getPayProvider().id === "mock",
  });
}
