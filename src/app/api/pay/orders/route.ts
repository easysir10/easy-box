import { NextResponse } from "next/server";
import { currentUser, publicUser } from "@/lib/auth";
import { getPointsPackage, ONLINE_PURCHASE_ENABLED, POINTS_PACKAGES } from "@/lib/pricing";
import { getPayProvider } from "@/lib/payment";
import { createOrder, findUserById, listUserOrders } from "@/lib/store";

/** 创建充值订单，返回收银台跳转地址 */
export async function POST(req: Request) {
  if (!ONLINE_PURCHASE_ENABLED) {
    return NextResponse.json({ error: "在线购买暂未开放，请通过闲鱼购买卡密后兑换" }, { status: 403 });
  }
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

  const body = await req.json().catch(() => ({} as { packageId?: string }));
  const pkg = getPointsPackage(typeof body.packageId === "string" ? body.packageId : "");
  if (!pkg) {
    return NextResponse.json(
      { error: "套餐不存在", packages: POINTS_PACKAGES.map((p) => p.id) },
      { status: 400 }
    );
  }

  const order = await createOrder({
    userId: user.id,
    packageId: pkg.id,
    points: pkg.points,
    amountCents: pkg.priceCents,
    provider: getPayProvider().id,
  });

  const { payUrl } = await getPayProvider().createPayment({
    orderNo: order.orderNo,
    amountCents: order.amountCents,
    points: order.points,
    subject: `${pkg.name} ${pkg.points} 点`,
  });

  return NextResponse.json({ orderNo: order.orderNo, payUrl, points: order.points, amountCents: order.amountCents });
}

/** 当前用户的最近订单 */
export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const orders = await listUserOrders(user.id, 20);
  const fresh = await findUserById(user.id);
  return NextResponse.json({
    orders: orders.map((o) => ({
      orderNo: o.orderNo,
      points: o.points,
      amountCents: o.amountCents,
      status: o.status,
      provider: o.provider,
      createdAt: o.createdAt,
      paidAt: o.paidAt,
    })),
    user: fresh ? publicUser(fresh) : null,
  });
}
