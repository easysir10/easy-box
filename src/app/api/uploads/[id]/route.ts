import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import {
  cleanupUploadChunkDir,
  getUploadSession,
  markUploadSessionStatus,
  receivedBytes,
  receivedChunkIndexes,
  totalChunks,
} from "@/lib/uploads";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const { id } = await params;
  const session = await getUploadSession(id);
  if (!session || session.userId !== user.id) {
    return NextResponse.json({ error: "上传会话不存在" }, { status: 404 });
  }
  if (session.status !== "open" || session.expiresAt <= Date.now()) {
    if (session.status === "open") {
      await markUploadSessionStatus(session.id, "expired", user.id);
      await cleanupUploadChunkDir(session.id);
    }
    return NextResponse.json({ error: "上传会话已使用或过期，请重新选择文件" }, { status: 410 });
  }
  const received = receivedChunkIndexes(session);
  return NextResponse.json({
    id: session.id,
    tool: session.tool,
    filename: session.filename,
    size: session.size,
    chunkSize: session.chunkSize,
    totalChunks: totalChunks(session),
    receivedChunks: received,
    receivedBytes: receivedBytes(session),
    expiresAt: session.expiresAt,
  });
}

/** 显式取消一次尚未提交的分片上传，释放磁盘。 */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const { id } = await params;
  const session = await getUploadSession(id);
  if (!session || session.userId !== user.id) {
    return NextResponse.json({ error: "上传会话不存在" }, { status: 404 });
  }
  if (session.status === "open") {
    await markUploadSessionStatus(session.id, "canceled", user.id);
    await cleanupUploadChunkDir(session.id);
  }
  return NextResponse.json({ ok: true });
}
