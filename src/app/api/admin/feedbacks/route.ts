import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import {
  compensateFeedback,
  listFeedbacks,
  replyFeedback,
  type FeedbackStatus,
} from "@/lib/store";

const STATUSES: FeedbackStatus[] = ["open", "processing", "resolved", "closed"];

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "未登录" }, { status: 401 });
  const feedbacks = await listFeedbacks(200);
  return NextResponse.json({ feedbacks });
}

/**
 * 处理反馈：action = reply（改状态 + 可选回复）/ compensate（补偿点数）
 * 补偿为幂等操作，每条反馈只能补偿一次。
 */
export async function POST(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "未登录" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const id = Math.round(Number(body.id));
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "参数错误" }, { status: 400 });
  }

  if (body.action === "reply") {
    const reply = String(body.reply ?? "").trim();
    if (reply.length > 500) return NextResponse.json({ error: "回复请控制在 500 字以内" }, { status: 400 });
    const status = STATUSES.includes(body.status as FeedbackStatus)
      ? (body.status as FeedbackStatus)
      : "processing";
    if (!reply && status === "processing") {
      return NextResponse.json({ error: "回复内容不能为空，或选择一个状态" }, { status: 400 });
    }
    await replyFeedback(id, reply, status);
    return NextResponse.json({ ok: true });
  }

  if (body.action === "compensate") {
    const points = Math.round(Number(body.points));
    if (!Number.isFinite(points) || points <= 0 || points > 10000) {
      return NextResponse.json({ error: "补偿点数需在 1~10000 之间" }, { status: 400 });
    }
    const balance = await compensateFeedback(id, points);
    if (balance === null) {
      return NextResponse.json({ error: "该反馈不存在或已补偿过" }, { status: 400 });
    }
    return NextResponse.json({ ok: true, balance });
  }

  return NextResponse.json({ error: "未知操作" }, { status: 400 });
}
