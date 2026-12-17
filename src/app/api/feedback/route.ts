import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { getTool } from "@/lib/pricing";
import { countRecentFeedbacks, createFeedback, listFeedbacksByUser } from "@/lib/store";

const CONTENT_MIN = 5;
const CONTENT_MAX = 1000;
const CONTACT_MAX = 64;
const DAILY_LIMIT_PER_USER = 10;

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const feedbacks = await listFeedbacksByUser(user.id, 30);
  return NextResponse.json({ feedbacks });
}

export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const type = body.type === "suggestion" ? "suggestion" : "bug";

  const content = String(body.content ?? "").trim();
  if (content.length < CONTENT_MIN) {
    return NextResponse.json({ error: `请描述具体问题，至少 ${CONTENT_MIN} 个字` }, { status: 400 });
  }
  if (content.length > CONTENT_MAX) {
    return NextResponse.json({ error: `描述太长了，请控制在 ${CONTENT_MAX} 字以内` }, { status: 400 });
  }

  // 问题反馈可关联工具；建议不绑定工具
  let tool: string | null = null;
  if (type === "bug" && typeof body.tool === "string" && body.tool) {
    if (!getTool(body.tool)) {
      return NextResponse.json({ error: "关联的工具不存在" }, { status: 400 });
    }
    tool = body.tool;
  }

  const contact = String(body.contact ?? "").trim().slice(0, CONTACT_MAX) || null;

  if ((await countRecentFeedbacks(user.id, 24 * 3600 * 1000)) >= DAILY_LIMIT_PER_USER) {
    return NextResponse.json({ error: "今日反馈条数已达上限（10 条），请明天再试" }, { status: 429 });
  }

  const feedback = await createFeedback({
    userId: user.id,
    type,
    tool: tool ?? undefined,
    content,
    contact: contact ?? undefined,
  });
  return NextResponse.json({ feedback });
}
