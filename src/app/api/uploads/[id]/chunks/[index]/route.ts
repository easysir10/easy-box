import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { rateLimit } from "@/lib/rateLimit";
import {
  cleanupUploadChunkDir,
  expectedChunkSize,
  getUploadSession,
  markUploadSessionStatus,
  saveUploadChunk,
  totalChunks,
} from "@/lib/uploads";

export const dynamic = "force-dynamic";

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string; index: string }> }
) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const limited = rateLimit(`upload-chunk:u:${user.id}`, 5000, 3600 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "上传过于频繁，请稍后再试" }, { status: 429 });

  const { id, index: rawIndex } = await params;
  const index = Number(rawIndex);
  const session = await getUploadSession(id);
  if (!session || session.userId !== user.id) {
    return NextResponse.json({ error: "上传会话不存在" }, { status: 404 });
  }
  if (session.status !== "open" || session.expiresAt <= Date.now()) {
    if (session.status === "open") {
      await markUploadSessionStatus(session.id, "expired", user.id);
      await cleanupUploadChunkDir(session.id);
    }
    return NextResponse.json({ error: "上传会话已使用或过期，请重新提交" }, { status: 410 });
  }
  if (!Number.isInteger(index) || index < 0 || index >= totalChunks(session)) {
    return NextResponse.json({ error: "分片序号无效" }, { status: 400 });
  }
  const expected = expectedChunkSize(session, index);
  const declared = Number(req.headers.get("content-length") || 0);
  if (declared > expected) {
    return NextResponse.json({ error: "单个分片超过允许大小" }, { status: 413 });
  }
  const body = Buffer.from(await req.arrayBuffer());
  if (body.length !== expected) {
    return NextResponse.json({ error: `分片大小不正确，应为 ${expected} 字节` }, { status: 400 });
  }
  try {
    const result = await saveUploadChunk(session, index, body);
    return NextResponse.json({ ok: true, index, ...result });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "分片保存失败" }, { status: 400 });
  }
}
