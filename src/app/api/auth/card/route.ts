import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { clientIp, currentUser, makeSessionToken, publicUser, sessionCookieOptions, USER_COOKIE } from "@/lib/auth";
import { findCardByKey, findUserById, isGuestUsername, redeemCard, redeemCardForNewGuest } from "@/lib/store";
import { rateLimit } from "@/lib/rateLimit";

/** 卡密兑换限流：同 IP 每小时 30 次，防高频探测卡密/打挂数据库 */
const CARD_REDEEM_MAX_PER_HOUR = 30;

/**
 * 闲鱼购买的卡密在此兑换。
 * 已登录：整卡剩余点数转入当前账户。
 * 未登录（免注册）：有效卡密自动创建临时账号并直接登录；已使用的卡密若兑换方是临时账号，
 * 凭卡密找回该账号（换设备 / 清除浏览器缓存后仍可用卡密回到自己的点数）。
 */
export async function POST(req: Request) {
  const ipLimit = rateLimit(`card:${clientIp(req)}`, CARD_REDEEM_MAX_PER_HOUR, 3600 * 1000);
  if (!ipLimit.ok) {
    return NextResponse.json({ error: "操作过于频繁，请稍后再试", retryAfter: ipLimit.retryAfter }, { status: 429 });
  }

  const body = await req.json().catch(() => ({} as { key?: string }));
  const key = typeof body.key === "string" ? body.key.trim() : "";
  if (!key) return NextResponse.json({ error: "请输入卡密" }, { status: 400 });

  const user = await currentUser();

  if (user) {
    const result = await redeemCard(key, user.id);
    if (!result) return NextResponse.json({ error: "卡密不存在、已使用或已被禁用" }, { status: 404 });
    return NextResponse.json({ credited: result.credited, user: { ...publicUser(user), points: result.balance } });
  }

  const card = await findCardByKey(key);
  if (!card) return NextResponse.json({ error: "卡密不存在、已使用或已被禁用" }, { status: 404 });

  // 有效卡密：自动创建临时账号（免注册），点数即时到账并登录
  if (card.status === "active") {
    const result = await redeemCardForNewGuest(key, { signupIp: clientIp(req) });
    if (!result) return NextResponse.json({ error: "卡密不存在、已使用或已被禁用" }, { status: 404 });
    const store = await cookies();
    store.set(USER_COOKIE, makeSessionToken(result.user.id), sessionCookieOptions());
    return NextResponse.json({
      credited: result.credited,
      guestCreated: true,
      user: { ...publicUser(result.user), points: result.balance },
    });
  }

  // 已使用的卡密：兑换方是临时账号时凭卡密找回；普通账号请用邮箱/密码登录
  if (card.status === "used" && card.redeemedBy) {
    const owner = await findUserById(card.redeemedBy);
    if (owner && owner.status === "active" && isGuestUsername(owner.username)) {
      const store = await cookies();
      store.set(USER_COOKIE, makeSessionToken(owner.id), sessionCookieOptions());
      return NextResponse.json({ credited: 0, guestRecovered: true, user: publicUser(owner) });
    }
  }

  return NextResponse.json({ error: "卡密不存在、已使用或已被禁用" }, { status: 404 });
}
