import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import {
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

/** 处理反馈：action = reply（改状态 + 可选回复）。社区免费版不再发放点数补偿。 */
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

  return NextResponse.json({ error: "未知操作" }, { status: 400 });
}
