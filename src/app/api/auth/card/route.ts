import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { CARD_COOKIE, publicCard } from "@/lib/auth";
import { findCardByKey } from "@/lib/store";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({} as { key?: string }));
  const key = typeof body.key === "string" ? body.key : "";
  if (!key.trim()) return NextResponse.json({ error: "请输入卡密" }, { status: 400 });
  const card = findCardByKey(key);
  if (!card || card.disabled) return NextResponse.json({ error: "卡密不存在或已被禁用" }, { status: 404 });
  const store = await cookies();
  store.set(CARD_COOKIE, card.token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return NextResponse.json({ card: publicCard(card) });
}
