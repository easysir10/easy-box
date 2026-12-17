import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { createCards, listCards } from "@/lib/store";

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "未登录" }, { status: 401 });
  const cards = await listCards(200);
  return NextResponse.json({
    cards: cards.map((c) => ({
      key: c.key,
      points: c.points,
      totalPoints: c.totalPoints,
      status: c.status,
      createdAt: c.createdAt,
      note: c.note,
      channel: c.channel,
    })),
  });
}

export async function POST(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "未登录" }, { status: 401 });
  const body = await req.json().catch(() => ({} as { count?: number; points?: number; note?: string; channel?: string }));
  const count = Math.min(200, Math.max(1, Math.round(Number(body.count) || 1)));
  const points = Math.min(100000, Math.max(1, Math.round(Number(body.points) || 0)));
  if (!points) return NextResponse.json({ error: "点数必须大于 0" }, { status: 400 });
  const note = typeof body.note === "string" ? body.note.slice(0, 50) : undefined;
  const channel = typeof body.channel === "string" && body.channel.trim() ? body.channel.trim().slice(0, 32) : undefined;
  const cards = await createCards(count, points, note, channel);
  return NextResponse.json({ keys: cards.map((c) => c.key) });
}
