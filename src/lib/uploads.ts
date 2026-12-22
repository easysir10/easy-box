import crypto from "crypto";
import fs from "fs";
import path from "path";
import { execute, query, queryOne, type Tx } from "./db";
import { CHUNK_DIR, uploadChunkDir } from "./files";

export const UPLOAD_CHUNK_SIZE = 4 * 1024 * 1024;
export const UPLOAD_SESSION_TTL_MS = 24 * 3600 * 1000;

export type UploadSession = {
  id: string;
  userId: number;
  tool: string;
  filename: string;
  size: number;
  chunkSize: number;
  status: "open" | "used" | "expired" | "canceled";
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
};

type UploadRow = {
  id: string;
  user_id: number;
  tool: string;
  filename: string;
  size: number;
  chunk_size: number;
  status: string;
  created_at: number;
  updated_at: number;
  expires_at: number;
};

function toSession(r: UploadRow): UploadSession {
  return {
    id: r.id,
    userId: Number(r.user_id),
    tool: r.tool,
    filename: r.filename,
    size: Number(r.size),
    chunkSize: Number(r.chunk_size),
    status: r.status as UploadSession["status"],
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
    expiresAt: Number(r.expires_at),
  };
}

export function totalChunks(session: Pick<UploadSession, "size" | "chunkSize">): number {
  return Math.max(1, Math.ceil(session.size / session.chunkSize));
}

export function expectedChunkSize(session: Pick<UploadSession, "size" | "chunkSize">, index: number): number {
  return Math.min(session.chunkSize, session.size - index * session.chunkSize);
}

export async function createUploadSession(input: {
  userId: number;
  tool: string;
  filename: string;
  size: number;
}): Promise<UploadSession> {
  const now = Date.now();
  const id = crypto.randomUUID();
  await execute(
    `INSERT INTO upload_sessions
      (id, user_id, tool, filename, size, chunk_size, status, created_at, updated_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?, ?)`,
    [
      id, input.userId, input.tool, input.filename, input.size, UPLOAD_CHUNK_SIZE,
      now, now, now + UPLOAD_SESSION_TTL_MS,
    ]
  );
  return {
    id,
    userId: input.userId,
    tool: input.tool,
    filename: input.filename,
    size: input.size,
    chunkSize: UPLOAD_CHUNK_SIZE,
    status: "open",
    createdAt: now,
    updatedAt: now,
    expiresAt: now + UPLOAD_SESSION_TTL_MS,
  };
}

export async function getUploadSession(id: string): Promise<UploadSession | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const row = await queryOne<UploadRow>("SELECT * FROM upload_sessions WHERE id = ?", [id]);
  return row ? toSession(row) : null;
}

function chunkFile(id: string, index: number): string {
  return path.join(uploadChunkDir(id), `${String(index).padStart(8, "0")}.part`);
}

/** 只认大小完全正确的分片，半写文件不会被当作已上传。 */
export function receivedChunkIndexes(session: UploadSession): number[] {
  const count = totalChunks(session);
  const received: number[] = [];
  for (let i = 0; i < count; i++) {
    try {
      if (fs.statSync(chunkFile(session.id, i)).size === expectedChunkSize(session, i)) received.push(i);
    } catch {
      // 尚未上传
    }
  }
  return received;
}

export function receivedBytes(session: UploadSession): number {
  return receivedChunkIndexes(session).reduce((sum, i) => sum + expectedChunkSize(session, i), 0);
}

export async function saveUploadChunk(
  session: UploadSession,
  index: number,
  body: Buffer
): Promise<{ received: number; total: number }> {
  const total = totalChunks(session);
  if (!Number.isInteger(index) || index < 0 || index >= total) throw new Error("分片序号无效");
  const expected = expectedChunkSize(session, index);
  if (body.length !== expected) throw new Error(`分片大小不正确，应为 ${expected} 字节`);
  const dir = uploadChunkDir(session.id);
  fs.mkdirSync(dir, { recursive: true });
  const target = chunkFile(session.id, index);
  try {
    if (fs.statSync(target).size === expected) {
      return { received: receivedChunkIndexes(session).length, total };
    }
  } catch {
    // 首次写入
  }
  const tmp = `${target}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  await fs.promises.writeFile(tmp, body);
  await fs.promises.rename(tmp, target);
  await execute("UPDATE upload_sessions SET updated_at = ? WHERE id = ? AND status = 'open'", [
    Date.now(), session.id,
  ]);
  return { received: receivedChunkIndexes(session).length, total };
}

/**
 * 用固定 1MB 缓冲逐片拼接，整个过程不把大文件读入内存。
 * 调用前已校验所有分片大小。
 */
export async function assembleUploadSession(session: UploadSession, target: string): Promise<void> {
  const total = totalChunks(session);
  const received = new Set(receivedChunkIndexes(session));
  if (received.size !== total) throw new Error(`分片尚未上传完整（${received.size}/${total}）`);
  const out = await fs.promises.open(target, "w");
  const buf = Buffer.allocUnsafe(1024 * 1024);
  let written = 0;
  try {
    for (let i = 0; i < total; i++) {
      const input = await fs.promises.open(chunkFile(session.id, i), "r");
      try {
        let position = 0;
        while (true) {
          const { bytesRead } = await input.read(buf, 0, buf.length, position);
          if (!bytesRead) break;
          position += bytesRead;
          await out.write(buf, 0, bytesRead, written);
          written += bytesRead;
        }
      } finally {
        await input.close();
      }
    }
  } finally {
    await out.close();
  }
  if (written !== session.size) {
    await fs.promises.rm(target, { force: true });
    throw new Error("合并后的文件大小不一致，请重新上传");
  }
}

export async function markUploadSessionStatus(
  id: string,
  status: "expired" | "canceled",
  userId?: number
): Promise<void> {
  if (userId === undefined) {
    await execute("UPDATE upload_sessions SET status = ?, updated_at = ? WHERE id = ?", [status, Date.now(), id]);
  } else {
    await execute("UPDATE upload_sessions SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?", [
      status, Date.now(), id, userId,
    ]);
  }
}

/** 在任务创建事务中占用分片会话；任何并发/重复提交都只有一个能成功。 */
export async function consumeUploadSessions(
  tx: Tx,
  ids: string[],
  userId: number
): Promise<boolean> {
  if (!ids.length) return true;
  const now = Date.now();
  const res = await tx.execute(
    `UPDATE upload_sessions SET status = 'used', updated_at = ?
     WHERE id IN (${ids.map(() => "?").join(",")}) AND user_id = ? AND status = 'open' AND expires_at > ?`,
    [now, ...ids, userId, now]
  );
  return Number(res.affectedRows) === ids.length;
}

export async function cleanupUploadChunkDir(id: string): Promise<void> {
  await fs.promises.rm(uploadChunkDir(id), { recursive: true, force: true }).catch(() => undefined);
}

/** 清理过期会话、已用会话和孤儿分片目录。 */
export async function cleanupExpiredUploads(): Promise<number> {
  const now = Date.now();
  const rows = await query<UploadRow>(
    `SELECT * FROM upload_sessions
     WHERE (status = 'open' AND expires_at <= ?) OR status IN ('used','expired','canceled')`,
    [now]
  );
  let cleaned = 0;
  for (const row of rows) {
    const s = toSession(row);
    const stale = s.status !== "open" || s.expiresAt <= now;
    if (!stale) continue;
    await cleanupUploadChunkDir(s.id);
    if (s.status === "open") await markUploadSessionStatus(s.id, "expired");
    cleaned++;
  }
  await execute(
    "DELETE FROM upload_sessions WHERE status IN ('used','expired','canceled') AND updated_at < ?",
    [now - 7 * 24 * 3600 * 1000]
  );
  if (fs.existsSync(CHUNK_DIR)) {
    for (const entry of fs.readdirSync(CHUNK_DIR)) {
      const p = path.join(CHUNK_DIR, entry);
      try {
        if (now - fs.statSync(p).mtimeMs > UPLOAD_SESSION_TTL_MS) {
          fs.rmSync(p, { recursive: true, force: true });
        }
      } catch {
        // 忽略单个目录的清理失败
      }
    }
  }
  return cleaned;
}
