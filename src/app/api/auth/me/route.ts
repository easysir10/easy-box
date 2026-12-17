import { NextResponse } from "next/server";
import { currentCard, publicCard } from "@/lib/auth";

export async function GET() {
  const card = await currentCard();
  return NextResponse.json({ card: card ? publicCard(card) : null });
}
