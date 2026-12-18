import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { ONLINE_PURCHASE_ENABLED } from "@/lib/pricing";
import { getPayProvider } from "@/lib/payment";
import { getOrder, markOrderPaid } from "@/lib/store";

/**
 * 模拟支付网关回调：把 pending 订单标记为已支付并上点（幂等）。
 * 仅在 mock 渠道下开放；接入真实渠道后由 /api/pay/notify/[provider] 完成同样动作。
 */
export async function POST(req: Request) {
  if (!ONLINE_PURCHASE_ENABLED) {
    return NextResponse.json({ error: "在线购买暂未开放，请通过闲鱼购买卡密后兑换" }, { status: 403 });
  }
  const provider = getPayProvider();
  if (provider.id !== "mock") {
    return NextResponse.json({ error: "当前支付渠道不支持模拟支付" }, { status: 400 });
  }
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

  const body = await req.json().catch(() => ({} as { orderNo?: string }));
  const orderNo = typeof body.orderNo === "string" ? body.orderNo.trim() : "";
  if (!orderNo) return NextResponse.json({ error: "缺少订单号" }, { status: 400 });

  const order = await getOrder(orderNo);
  if (!order || order.userId !== user.id) return NextResponse.json({ error: "订单不存在" }, { status: 404 });
  if (order.provider !== "mock") return NextResponse.json({ error: "订单渠道不匹配" }, { status: 400 });

  const paid = await markOrderPaid(orderNo, `mock_${Date.now()}`);
  return NextResponse.json({
    orderNo: paid?.orderNo ?? orderNo,
    status: paid?.status ?? order.status,
    points: paid?.points ?? order.points,
  });
}
