import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { CARD_COOKIE } from "@/lib/auth";

export async function POST() {
  const store = await cookies();
  store.delete(CARD_COOKIE);
  return NextResponse.json({ ok: true });
}
