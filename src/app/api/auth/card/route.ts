import { NextResponse } from "next/server";
import { currentUser, publicUser } from "@/lib/auth";
import { redeemCard } from "@/lib/store";

/** 闲鱼购买的卡密在此兑换：整卡剩余点数转入当前登录账户 */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

  const body = await req.json().catch(() => ({} as { key?: string }));
  const key = typeof body.key === "string" ? body.key.trim() : "";
  if (!key) return NextResponse.json({ error: "请输入卡密" }, { status: 400 });

  const result = await redeemCard(key, user.id);
  if (!result) return NextResponse.json({ error: "卡密不存在、已使用或已被禁用" }, { status: 404 });
  return NextResponse.json({ credited: result.credited, user: { ...publicUser(user), points: result.balance } });
}
