import crypto from "crypto";
import { execute, initSchema, query, queryOne, withTx, type Tx } from "./db";
import { adminPassword, adminUsername, assertSecureProductionConfig, hashPassword, NO_PASSWORD_SENTINEL } from "./password";
import { SMS_CODE_TTL_MINUTES } from "./sms";
import { EMAIL_CODE_TTL_MINUTES } from "./email";
import { listLockedFiles } from "./files";
import { queueClassForTool, type QueueClass } from "./queuePolicy";
import { consumeUploadSessions } from "./uploads";
import type { PriceQuote } from "./quote";

export type User = {
  id: number;
  username: string;
  passwordHash: string;
  role: "user" | "admin";
  points: number;
  status: "active" | "disabled";
  channel?: string;
  signupIp?: string;
  createdAt: number;
};

export type Card = {
  id: number;
  key: string;
  points: number;
  totalPoints: number;
  status: "active" | "used" | "disabled";
  note?: string;
  channel?: string;
  redeemedBy?: number;
  redeemedAt?: number;
  createdAt: number;
};

export type JobFile = { name: string; size: number };

export type Job = {
  id: string;
  userId: number;
  tool: string;
  params: Record<string, string | number>;
  status: "queued" | "processing" | "done" | "failed";
  queueClass: QueueClass;
  visitorId?: string;
  error?: string;
  cost: number;
  billing?: PriceQuote;
  files: JobFile[];
  outputs: JobFile[];
  createdAt: number;
  startedAt?: number;
  finishedAt?: number;
  attempts: number;
};

export type Order = {
  id: number;
  orderNo: string;
  userId: number;
  packageId: string;
  points: number;
  amountCents: number;
  status: "pending" | "paid" | "expired";
  provider: string;
  providerTradeNo?: string;
  paidAt?: number;
  createdAt: number;
};

export type LedgerEntry = {
  id: number;
  userId: number;
  delta: number;
  balanceAfter: number;
  reason: string;
  ref?: string;
  createdAt: number;
};

export type FeedbackType = "bug" | "suggestion";
export type FeedbackStatus = "open" | "processing" | "resolved" | "closed";

export type Feedback = {
  id: number;
  userId: number;
  type: FeedbackType;
  tool?: string;
  content: string;
  contact?: string;
  status: FeedbackStatus;
  reply?: string;
  compensationPoints: number;
  compensatedAt?: number;
  createdAt: number;
  updatedAt: number;
};

export type FeedbackWithUser = Feedback & { username: string };

type UserRow = {
  id: number;
  username: string;
  password_hash: string;
  role: string;
  points: number;
  status: string;
  channel: string | null;
  signup_ip: string | null;
  created_at: number;
};

type CardRow = {
  id: number;
  card_key: string;
  points: number;
  total_points: number;
  status: string;
  note: string | null;
  channel: string | null;
  redeemed_by: number | null;
  redeemed_at: number | null;
  created_at: number;
};

type JobRow = {
  id: string;
  user_id: number;
  tool: string;
  params: unknown;
  status: string;
  queue_class: string;
  visitor_id: string | null;
  error: string | null;
  cost: number;
  billing_snapshot: unknown;
  files: unknown;
  outputs: unknown;
  created_at: number;
  started_at: number | null;
  finished_at: number | null;
  attempts: number;
};

type OrderRow = {
  id: number;
  order_no: string;
  user_id: number;
  package_id: string;
  points: number;
  amount_cents: number;
  status: string;
  provider: string;
  provider_trade_no: string | null;
  paid_at: number | null;
  created_at: number;
};

type LedgerRow = {
  id: number;
  user_id: number;
  delta: number;
  balance_after: number;
  reason: string;
  ref: string | null;
  created_at: number;
};

type FeedbackRow = {
  id: number;
  user_id: number;
  type: string;
  tool: string | null;
  content: string;
  contact: string | null;
  status: string;
  reply: string | null;
  compensation_points: number;
  compensated_at: number | null;
  created_at: number;
  updated_at: number;
};

function parseJson<T>(v: unknown, fallback: T): T {
  if (v == null) return fallback;
  if (typeof v === "string") {
    try {
      return JSON.parse(v) as T;
    } catch {
      return fallback;
    }
  }
  return v as T;
}

function toUser(r: UserRow): User {
  return {
    id: r.id,
    username: r.username,
    passwordHash: r.password_hash,
    role: (r.role === "admin" ? "admin" : "user"),
    points: r.points,
    status: r.status as User["status"],
    channel: r.channel ?? undefined,
    signupIp: r.signup_ip ?? undefined,
    createdAt: r.created_at,
  };
}

function toCard(r: CardRow): Card {
  return {
    id: r.id,
    key: r.card_key,
    points: r.points,
    totalPoints: r.total_points,
    status: r.status as Card["status"],
    note: r.note ?? undefined,
    channel: r.channel ?? undefined,
    redeemedBy: r.redeemed_by ?? undefined,
    redeemedAt: r.redeemed_at ?? undefined,
    createdAt: r.created_at,
  };
}

function toJob(r: JobRow): Job {
  return {
    id: r.id,
    userId: r.user_id,
    tool: r.tool,
    params: parseJson(r.params, {}),
    status: r.status as Job["status"],
    queueClass: r.queue_class === "heavy" ? "heavy" : "light",
    visitorId: r.visitor_id ?? undefined,
    error: r.error ?? undefined,
    cost: r.cost,
    billing: parseJson<PriceQuote | undefined>(r.billing_snapshot, undefined),
    files: parseJson<JobFile[]>(r.files, []),
    outputs: parseJson<JobFile[]>(r.outputs, []),
    createdAt: r.created_at,
    startedAt: r.started_at ?? undefined,
    finishedAt: r.finished_at ?? undefined,
    attempts: Number(r.attempts ?? 0),
  };
}

function toOrder(r: OrderRow): Order {
  return {
    id: r.id,
    orderNo: r.order_no,
    userId: r.user_id,
    packageId: r.package_id,
    points: r.points,
    amountCents: r.amount_cents,
    status: r.status as Order["status"],
    provider: r.provider,
    providerTradeNo: r.provider_trade_no ?? undefined,
    paidAt: r.paid_at ?? undefined,
    createdAt: r.created_at,
  };
}

function toLedger(r: LedgerRow): LedgerEntry {
  return {
    id: r.id,
    userId: r.user_id,
    delta: r.delta,
    balanceAfter: r.balance_after,
    reason: r.reason,
    ref: r.ref ?? undefined,
    createdAt: r.created_at,
  };
}

function toFeedback(r: FeedbackRow): Feedback {
  return {
    id: r.id,
    userId: r.user_id,
    type: r.type === "suggestion" ? "suggestion" : "bug",
    tool: r.tool ?? undefined,
    content: r.content,
    contact: r.contact ?? undefined,
    status: (["open", "processing", "resolved", "closed"].includes(r.status)
      ? r.status
      : "open") as FeedbackStatus,
    reply: r.reply ?? undefined,
    compensationPoints: r.compensation_points,
    compensatedAt: r.compensated_at ?? undefined,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

// ---------------- users ----------------

export async function findUserById(id: number): Promise<User | null> {
  const r = await queryOne<UserRow>("SELECT * FROM users WHERE id = ?", [id]);
  return r ? toUser(r) : null;
}

export async function findUserByUsername(username: string): Promise<User | null> {
  const r = await queryOne<UserRow>("SELECT * FROM users WHERE username = ?", [username]);
  return r ? toUser(r) : null;
}

/** 注册新用户并赠送点数（点数在 settings 里可配置）；channel 为注册来源归因（如闲鱼商品缩写） */
export async function createUser(
  username: string,
  passwordHash: string,
  bonusPoints: number,
  role: "user" | "admin" = "user",
  extra?: { channel?: string; signupIp?: string }
): Promise<User> {
  const now = Date.now();
  return withTx(async (tx) => {
    const res = await tx.execute(
      "INSERT INTO users (username, password_hash, role, points, status, channel, signup_ip, created_at, updated_at) VALUES (?, ?, ?, ?, 'active', ?, ?, ?, ?)",
      [username, passwordHash, role, bonusPoints, extra?.channel ?? null, extra?.signupIp ?? null, now, now]
    );
    const userId = Number(res.insertId);
    if (bonusPoints > 0) {
      await tx.query(
        "INSERT INTO point_ledger (user_id, delta, balance_after, reason, ref, created_at) VALUES (?, ?, ?, 'signup', NULL, ?)",
        [userId, bonusPoints, bonusPoints, now]
      );
    }
    const row = await tx.queryOne<UserRow>("SELECT * FROM users WHERE id = ?", [userId]);
    return toUser(row!);
  });
}

/**
 * 启动时内置管理员账号：用户名/密码来自 ADMIN_USERNAME / ADMIN_PASSWORD（默认 admin / admin123）。
 * 账号不存在则创建；已存在则同步密码与状态，环境变量始终是管理员凭据的最终来源（忘记密码改 .env 重启即可找回）。
 */
export async function ensureAdminUser(): Promise<void> {
  assertSecureProductionConfig();
  const username = adminUsername();
  const existing = await findUserByUsername(username);
  const passwordHash = hashPassword(adminPassword());
  const now = Date.now();
  if (!existing) {
    await query(
      "INSERT INTO users (username, password_hash, role, points, status, created_at, updated_at) VALUES (?, ?, 'admin', 0, 'active', ?, ?)",
      [username, passwordHash, now, now]
    );
    return;
  }
  if (existing.passwordHash !== passwordHash || existing.role !== "admin" || existing.status !== "active") {
    await query("UPDATE users SET password_hash = ?, role = 'admin', status = 'active', updated_at = ? WHERE id = ?", [
      passwordHash,
      now,
      existing.id,
    ]);
  }
}

export async function setUserStatus(userId: number, status: "active" | "disabled"): Promise<void> {
  await query("UPDATE users SET status = ?, updated_at = ? WHERE id = ?", [status, Date.now(), userId]);
}

/** 设置/修改当前账号密码（登录态下操作） */
export async function setUserPassword(userId: number, passwordHash: string): Promise<void> {
  await query("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?", [passwordHash, Date.now(), userId]);
}

export async function listUsers(limit = 200): Promise<User[]> {
  const rows = await query<UserRow>("SELECT * FROM users ORDER BY id DESC LIMIT ?", [limit]);
  return rows.map(toUser);
}

// ---------------- 点数（加/扣，全部记流水）----------------

async function addPoints(userId: number, delta: number, reason: string, ref: string | null, t: Tx): Promise<number> {
  await t.query("UPDATE users SET points = points + ?, updated_at = ? WHERE id = ?", [
    delta,
    Date.now(),
    userId,
  ]);
  const after = await t.queryOne<{ points: number }>("SELECT points FROM users WHERE id = ?", [userId]);
  const balance = Number(after?.points ?? 0);
  await t.query(
    "INSERT INTO point_ledger (user_id, delta, balance_after, reason, ref, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    [userId, delta, balance, reason, ref, Date.now()]
  );
  return balance;
}

/** 增加点数（注册赠送 / 卡密兑换 / 购买到账 / 失败退点） */
export async function creditPoints(
  userId: number,
  delta: number,
  reason: string,
  ref?: string
): Promise<number> {
  return withTx((t) => addPoints(userId, delta, reason, ref ?? null, t));
}

/** 扣减点数，余额不足返回 null */
async function spendPoints(
  t: Tx,
  userId: number,
  cost: number,
  reason: "spend" | "unlock",
  ref: string
): Promise<number | null> {
  const user = await t.queryOne<{ points: number }>("SELECT points FROM users WHERE id = ? FOR UPDATE", [userId]);
  if (!user || user.points < cost) return null;
  return cost ? addPoints(userId, -cost, reason, ref, t) : Number(user.points);
}

export async function listLedger(userId: number, limit = 20): Promise<LedgerEntry[]> {
  const rows = await query<LedgerRow>(
    "SELECT * FROM point_ledger WHERE user_id = ? ORDER BY id DESC LIMIT ?",
    [userId, limit]
  );
  return rows.map(toLedger);
}

/** 查某用户在指定 ref 上某事由的加点数额（如本单发放的首次任务奖励） */
export async function queryLedgerBonus(userId: number, reason: string, ref: string): Promise<number> {
  const r = await queryOne<{ delta: number }>(
    "SELECT delta FROM point_ledger WHERE user_id = ? AND reason = ? AND ref = ? AND delta > 0 ORDER BY id DESC LIMIT 1",
    [userId, reason, ref]
  );
  return r ? Number(r.delta) : 0;
}

/** 同 IP 时间窗口内的注册数（注册赠送防薅羊毛：超过上限的注册不再送点） */
export async function countRecentSignupsByIp(ip: string, windowMs: number): Promise<number> {
  const r = await queryOne<{ c: number }>(
    "SELECT COUNT(*) AS c FROM users WHERE role='user' AND LEFT(username,6) <> 'guest_' AND signup_ip = ? AND created_at > ?",
    [ip, Date.now() - windowMs]
  );
  return Number(r?.c ?? 0);
}

/** 首次任务成功奖励：每用户只发一次（幂等），返回实发点数；未配置或已发过返回 0 */
export async function awardFirstTaskBonus(userId: number, ref = "first-job"): Promise<number> {
  const bonus = await getTaskBonusPoints();
  if (bonus <= 0) return 0;
  return withTx(async (t) => {
    await t.queryOne("SELECT id FROM users WHERE id = ? FOR UPDATE", [userId]);
    const existing = await t.queryOne<{ id: number }>(
      "SELECT id FROM point_ledger WHERE user_id = ? AND reason = 'task_bonus' LIMIT 1",
      [userId]
    );
    if (existing) return 0;
    await addPoints(userId, bonus, "task_bonus", ref, t);
    return bonus;
  });
}

// ---------------- 卡密 ----------------

const KEY_CHARS = "2346789ABCDEFGHJKMNPQRSTUVWXYZ";

function genKey(): string {
  const group = () =>
    Array.from({ length: 4 }, () => KEY_CHARS[crypto.randomInt(KEY_CHARS.length)]).join("");
  return `EB-${group()}-${group()}-${group()}`;
}

export async function createCards(count: number, points: number, note?: string, channel?: string): Promise<Card[]> {
  const now = Date.now();
  const made: Card[] = [];
  for (let i = 0; i < count; i++) {
    const key = genKey();
    const res = await execute(
      "INSERT INTO cards (card_key, points, total_points, status, note, channel, created_at) VALUES (?, ?, ?, 'active', ?, ?, ?)",
      [key, points, points, note ?? null, channel ?? null, now]
    );
    made.push({
      id: Number(res.insertId),
      key,
      points,
      totalPoints: points,
      status: "active",
      note,
      channel,
      createdAt: now,
    });
  }
  return made;
}

export async function listCards(limit = 200): Promise<Card[]> {
  const rows = await query<CardRow>("SELECT * FROM cards ORDER BY id DESC LIMIT ?", [limit]);
  return rows.map(toCard);
}

/** 按卡密查卡（含已使用的，用于免注册兑换与临时账号找回） */
export async function findCardByKey(cardKey: string): Promise<Card | null> {
  const r = await queryOne<CardRow>("SELECT * FROM cards WHERE card_key = ?", [cardKey.trim().toUpperCase()]);
  return r ? toCard(r) : null;
}

/** 临时账号（免注册兑换卡密时自动创建）的用户名前缀：凭卡密可找回对应账号 */
export function isGuestUsername(username: string): boolean {
  return username.startsWith("guest_");
}

/** 在事务内创建临时账号：用户名 guest_ + 8 位随机字符，0 点、无密码（点数随后由兑换转入，不送注册点） */
async function insertGuestUser(t: Tx, extra?: { channel?: string; signupIp?: string }): Promise<User> {
  const now = Date.now();
  let lastError: unknown = null;
  for (let i = 0; i < 5; i++) {
    const username = `guest_${Array.from({ length: 8 }, () => KEY_CHARS[crypto.randomInt(KEY_CHARS.length)]).join("")}`;
    try {
      const res = await t.execute(
        "INSERT INTO users (username, password_hash, role, points, status, channel, signup_ip, created_at, updated_at) VALUES (?, ?, 'user', 0, 'active', ?, ?, ?, ?)",
        [username, NO_PASSWORD_SENTINEL, extra?.channel ?? null, extra?.signupIp ?? null, now, now]
      );
      const row = await t.queryOne<UserRow>("SELECT * FROM users WHERE id = ?", [Number(res.insertId)]);
      return toUser(row!);
    } catch (e) {
      lastError = e; // 用户名撞车（唯一键冲突）则换一个重试
    }
  }
  throw lastError ?? new Error("创建临时账号失败");
}

/** 未登录试用免费工具时创建 0 点临时账号，不送注册点数 */
export async function createAnonGuest(extra?: { signupIp?: string }): Promise<User> {
  return withTx((t) => insertGuestUser(t, { channel: "anon", signupIp: extra?.signupIp }));
}

// 旧版已兑换过卡密的试用账号可能仍标记为 anon，不能仅根据余额判定。
const trialCondition = `role='user' AND LEFT(username,6)='guest_' AND channel='anon'
  AND points=0 AND password_hash=? AND NOT EXISTS (SELECT 1 FROM point_ledger l WHERE l.user_id=users.id)`;

export async function isTrial(user: User) {
  return user.channel === "anon" && isGuestUsername(user.username) &&
    !!(await queryOne(`SELECT id FROM users WHERE id=? AND ${trialCondition}`, [user.id, NO_PASSWORD_SENTINEL]));
}

/** 用户明确确认后只转移最近的免费任务，不合并账号、余额或付费记录。 */
export async function transferTrialJobs(from: number, to: number) {
  if (from === to) return;
  await withTx(async (t) => {
    const trial = await t.queryOne(`SELECT id FROM users WHERE id=? AND ${trialCondition} FOR UPDATE`,
      [from, NO_PASSWORD_SENTINEL]);
    if (!trial) return;
    await t.query(`UPDATE jobs SET user_id=? WHERE user_id=? AND cost=0
      AND COALESCE(finished_at,created_at)>=? AND NOT EXISTS
      (SELECT 1 FROM job_unlocks u WHERE u.job_id=jobs.id)`, [to, from, Date.now() - 86400000]);
  });
}

/**
 * 免注册兑换：为有效卡密自动创建临时账号（用户名 guest_ 开头，继承卡密投放渠道），
 * 整卡点数转入临时账号，卡密置为已使用。全部在同一事务内，卡密无效/已用过返回 null。
 */
export async function redeemCardForNewGuest(
  cardKey: string,
  extra?: { signupIp?: string }
): Promise<{ user: User; credited: number; balance: number } | null> {
  const key = cardKey.trim().toUpperCase();
  return withTx(async (t) => {
    const cardRow = await t.queryOne<CardRow>("SELECT * FROM cards WHERE card_key = ? FOR UPDATE", [key]);
    if (!cardRow) return null;
    if (cardRow.status !== "active" || cardRow.points <= 0) return null;
    const user = await insertGuestUser(t, { channel: cardRow.channel ?? undefined, signupIp: extra?.signupIp });
    const now = Date.now();
    await t.query("UPDATE cards SET points = 0, status = 'used', redeemed_by = ?, redeemed_at = ? WHERE id = ?", [
      user.id,
      now,
      cardRow.id,
    ]);
    const balance = await addPoints(user.id, cardRow.points, "redeem", key, t);
    return { user, credited: cardRow.points, balance };
  });
}

/** 兑换卡密：整卡剩余点数转入用户账户，卡密置为已使用。返回到账点数；卡密无效/已用过返回 null */
export async function redeemCard(
  cardKey: string,
  userId: number
): Promise<{ credited: number; balance: number } | null> {
  const key = cardKey.trim().toUpperCase();
  return withTx(async (t) => {
    const cardRow = await t.queryOne<CardRow>("SELECT * FROM cards WHERE card_key = ? FOR UPDATE", [key]);
    if (!cardRow) return null;
    if (cardRow.status !== "active" || cardRow.points <= 0) return null;
    const now = Date.now();
    await t.query("UPDATE cards SET points = 0, status = 'used', redeemed_by = ?, redeemed_at = ? WHERE id = ?", [
      userId,
      now,
      cardRow.id,
    ]);
    const balance = await addPoints(userId, cardRow.points, "redeem", key, t);
    await t.query(`UPDATE users SET channel=? WHERE id=? AND channel='anon' AND LEFT(username,6)='guest_'`,
      [cardRow.channel || null, userId]);
    return { credited: cardRow.points, balance };
  });
}

// ---------------- 任务 ----------------

export async function createJob(job: Pick<Job, "id" | "userId" | "tool" | "params" | "cost" | "files"> & {
  visitorId?: string;
  uploadSessionIds?: string[];
  billing?: PriceQuote;
}) {
  return withTx(async (t) => {
    if (job.uploadSessionIds?.length) {
      const claimed = await consumeUploadSessions(t, job.uploadSessionIds, job.userId);
      if (!claimed) {
        const error = new Error("上传会话已使用或过期，请重新选择文件");
        Object.assign(error, { code: "UPLOAD_SESSION_INVALID" });
        throw error;
      }
    }
    const balance = await spendPoints(t, job.userId, job.cost, "spend", job.id);
    if (balance === null) return null;
    const queueClass = queueClassForTool(job.tool);
    await t.query(
      `INSERT INTO jobs
        (id, user_id, tool, params, status, queue_class, visitor_id, cost, billing_snapshot, files, outputs, created_at, attempts)
       VALUES (?, ?, ?, ?, 'queued', ?, ?, ?, ?, ?, '[]', ?, 0)`,
      [
        job.id, job.userId, job.tool, JSON.stringify(job.params), queueClass, job.visitorId ?? null,
        job.cost, job.billing ? JSON.stringify(job.billing) : null, JSON.stringify(job.files), Date.now(),
      ]
    );
    return balance;
  });
}

// 只有取得未完结任务行锁的事务能退款；状态、余额和流水一起提交。
export async function failJob(id: string, message: string) {
  return withTx(async (t) => {
    const row = await t.queryOne<JobRow>(
      "SELECT * FROM jobs WHERE id = ? AND status IN ('queued','processing') FOR UPDATE", [id]
    );
    if (!row) return false;
    await t.query("UPDATE jobs SET status = 'failed', error = ?, finished_at = ? WHERE id = ?", [
      message.slice(0, 500), Date.now(), id,
    ]);
    if (row.cost > 0) await addPoints(row.user_id, row.cost, "refund", id, t);
    return true;
  });
}

export async function clearJobFiles(id: string, userId: number, remove: () => Promise<void>) {
  return withTx(async (t) => {
    const row = await t.queryOne<JobRow>(
      "SELECT * FROM jobs WHERE id = ? AND user_id = ? AND status IN ('done','failed') FOR UPDATE", [id, userId]
    );
    if (!row) return false;
    await remove();
    await t.query("UPDATE jobs SET files = '[]', outputs = '[]' WHERE id = ?", [id]);
    return true;
  });
}

export async function getJob(id: string): Promise<Job | null> {
  const r = await queryOne<JobRow>("SELECT * FROM jobs WHERE id = ?", [id]);
  return r ? toJob(r) : null;
}

export async function updateJob(id: string, patch: Partial<Job>): Promise<void> {
  const sets: string[] = [];
  const params: unknown[] = [];
  if (patch.status !== undefined) {
    sets.push("status = ?");
    params.push(patch.status);
  }
  if (patch.error !== undefined) {
    sets.push("error = ?");
    params.push(patch.error);
  }
  if (patch.files !== undefined) {
    sets.push("files = ?");
    params.push(JSON.stringify(patch.files));
  }
  if (patch.outputs !== undefined) {
    sets.push("outputs = ?");
    params.push(JSON.stringify(patch.outputs));
  }
  if (patch.finishedAt !== undefined) {
    sets.push("finished_at = ?");
    params.push(patch.finishedAt);
  }
  if (patch.startedAt !== undefined) {
    sets.push("started_at = ?");
    params.push(patch.startedAt);
  }
  if (sets.length === 0) return;
  await query(`UPDATE jobs SET ${sets.join(", ")} WHERE id = ?`, [...params, id]);
}

export async function listJobs(limit = 50): Promise<Job[]> {
  const rows = await query<JobRow>("SELECT * FROM jobs ORDER BY created_at DESC, id DESC LIMIT ?", [limit]);
  return rows.map(toJob);
}

export async function listJobsByUser(userId: number, limit = 20, tool?: string, offset = 0, status?: string): Promise<Job[]> {
  const args: unknown[] = [userId];
  let where = "user_id = ?";
  if (tool) { where += " AND tool = ?"; args.push(tool); }
  if (status === "active") where += " AND status IN ('queued','processing')";
  if (status === "done" || status === "failed") { where += " AND status = ?"; args.push(status); }
  const rows = await query<JobRow>(
    `SELECT * FROM jobs WHERE ${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
    [...args, limit, offset]
  );
  return rows.map(toJob);
}

// ---------------- 免费预览解锁 ----------------

export async function unlockJob(userId: number, jobId: string, cost: number) {
  return withTx(async (t) => {
    const row = await t.queryOne<JobRow>(
      "SELECT * FROM jobs WHERE id = ? AND user_id = ? AND status = 'done' FOR UPDATE", [jobId, userId]
    );
    if (!row || !toJob(row).outputs.length || !listLockedFiles(jobId).length) return "expired";
    const prior = await t.queryOne("SELECT job_id FROM job_unlocks WHERE job_id = ?", [jobId]);
    const pointsLeft = await spendPoints(t, userId, prior ? 0 : cost, "unlock", jobId);
    if (pointsLeft === null) return null;
    if (!prior) await t.query("INSERT INTO job_unlocks (job_id, user_id, created_at) VALUES (?, ?, ?)", [
      jobId, userId, Date.now(),
    ]);
    return { unlocked: true, alreadyUnlocked: !!prior, pointsLeft };
  });
}

export async function isJobUnlocked(jobId: string): Promise<boolean> {
  const r = await queryOne<{ job_id: string }>("SELECT job_id FROM job_unlocks WHERE job_id = ?", [jobId]);
  return r !== null;
}

/** 批量查询一批任务中已解锁的（历史记录列表用，避免 N 次查询） */
export async function filterUnlockedJobIds(jobIds: string[]): Promise<Set<string>> {
  if (jobIds.length === 0) return new Set();
  const rows = await query<{ job_id: string }>(
    `SELECT job_id FROM job_unlocks WHERE job_id IN (${jobIds.map(() => "?").join(",")})`,
    jobIds
  );
  return new Set(rows.map((r) => r.job_id));
}

/** 已结束且早于 before 时间戳的任务（清理文件用） */
export async function listFinishedJobs(before: number, limit = 500): Promise<Job[]> {
  const rows = await query<JobRow>(
    "SELECT * FROM jobs WHERE status IN ('done','failed') AND (JSON_LENGTH(files) > 0 OR JSON_LENGTH(outputs) > 0) AND COALESCE(finished_at, created_at) < ? LIMIT ?",
    [before, limit]
  );
  return rows.map(toJob);
}

/**
 * 服务重启后恢复队列：排队中的任务继续等待；处理中被中断的任务清理后重排。
 * 同一任务累计 3 次中断才失败退点，避免坏文件无限重启占资源。
 */
export async function recoverJobs(maxAttempts = 3): Promise<{ requeued: number; failed: number }> {
  const rows = await query<JobRow>("SELECT * FROM jobs WHERE status IN ('queued', 'processing')");
  let requeued = 0;
  let failed = 0;
  for (const r of rows) {
    const job = toJob(r);
    if (r.status === "processing" && job.attempts >= maxAttempts) {
      const msg = job.cost > 0
        ? "任务多次被服务器重启中断，点数已自动退回，请稍后重试"
        : "任务多次被服务器重启中断，请稍后重试";
      if (await failJob(job.id, msg)) failed++;
      continue;
    }
    const res = await execute(
      "UPDATE jobs SET status = 'queued', started_at = NULL, error = NULL WHERE id = ? AND status = ?",
      [job.id, r.status]
    );
    if (Number(res.affectedRows) === 1) requeued++;
  }
  return { requeued, failed };
}

/**
 * MySQL 持久化领取任务：UPDATE 的 status 条件保证同一任务只会被一个 worker 领取。
 * 单实例部署下由内存 worker 控制总并发与重型队列并发；多实例也不会重复执行同一任务。
 */
export async function claimNextJob(eligible: QueueClass[]): Promise<Job | null> {
  if (!eligible.length) return null;
  const rows = await query<JobRow>(
    `SELECT * FROM jobs
     WHERE status = 'queued' AND queue_class IN (${eligible.map(() => "?").join(",")})
     ORDER BY created_at ASC, id ASC LIMIT 8`,
    eligible
  );
  for (const row of rows) {
    const res = await execute(
      "UPDATE jobs SET status = 'processing', started_at = ?, error = NULL, attempts = attempts + 1 WHERE id = ? AND status = 'queued'",
      [Date.now(), row.id]
    );
    if (Number(res.affectedRows) === 1) {
      const claimed = await getJob(row.id);
      if (claimed) return claimed;
    }
  }
  return null;
}

// ---------------- 订单 ----------------

function genOrderNo(): string {
  const t = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `EB${t}${rand}`;
}

export async function createOrder(input: {
  userId: number;
  packageId: string;
  points: number;
  amountCents: number;
  provider: string;
}): Promise<Order> {
  const orderNo = genOrderNo();
  const now = Date.now();
  await query(
    "INSERT INTO orders (order_no, user_id, package_id, points, amount_cents, status, provider, created_at) VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)",
    [orderNo, input.userId, input.packageId, input.points, input.amountCents, input.provider, now]
  );
  const order = await getOrder(orderNo);
  if (!order) throw new Error("订单创建失败");
  return order;
}

export async function getOrder(orderNo: string): Promise<Order | null> {
  const r = await queryOne<OrderRow>("SELECT * FROM orders WHERE order_no = ?", [orderNo]);
  return r ? toOrder(r) : null;
}

export async function listUserOrders(userId: number, limit = 20): Promise<Order[]> {
  const rows = await query<OrderRow>("SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT ?", [
    userId,
    limit,
  ]);
  return rows.map(toOrder);
}

export async function listOrders(limit = 200): Promise<Order[]> {
  const rows = await query<OrderRow>("SELECT * FROM orders ORDER BY id DESC LIMIT ?", [limit]);
  return rows.map(toOrder);
}

/**
 * 标记订单已支付并给用户上点。
 * 幂等：仅当订单仍为 pending 时生效，重复回调不会重复加点。
 * 真实支付回调与模拟支付都走这里。
 * 首充奖励：若配置 > 0 且该用户此前没有已支付订单，额外加送一次。
 */
export async function markOrderPaid(orderNo: string, providerTradeNo?: string): Promise<Order | null> {
  const firstBonus = await getFirstRechargeBonusPoints();
  return withTx(async (t) => {
    const orderRow = await t.queryOne<OrderRow>("SELECT * FROM orders WHERE order_no = ? FOR UPDATE", [orderNo]);
    if (!orderRow) return null;
    if (orderRow.status !== "pending") return toOrder(orderRow);
    const now = Date.now();
    await t.query("UPDATE orders SET status = 'paid', provider_trade_no = ?, paid_at = ? WHERE id = ?", [
      providerTradeNo ?? orderNo,
      now,
      orderRow.id,
    ]);
    await addPoints(orderRow.user_id, orderRow.points, "purchase", orderRow.order_no, t);
    if (firstBonus > 0) {
      const prior = await t.queryOne<{ id: number }>(
        "SELECT id FROM orders WHERE user_id = ? AND status = 'paid' AND order_no != ? LIMIT 1",
        [orderRow.user_id, orderNo]
      );
      if (!prior) {
        await addPoints(orderRow.user_id, firstBonus, "first_purchase_bonus", orderRow.order_no, t);
      }
    }
    return toOrder({
      ...orderRow,
      status: "paid",
      provider_trade_no: providerTradeNo ?? orderNo,
      paid_at: now,
    });
  });
}

// ---------------- 反馈 / 建议 ----------------

/** 用户提交反馈（bug 反馈或功能建议） */
export async function createFeedback(input: {
  userId: number;
  type: FeedbackType;
  tool?: string;
  content: string;
  contact?: string;
}): Promise<Feedback> {
  const now = Date.now();
  const res = await execute(
    "INSERT INTO feedbacks (user_id, type, tool, content, contact, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'open', ?, ?)",
    [input.userId, input.type, input.tool ?? null, input.content, input.contact ?? null, now, now]
  );
  const row = await queryOne<FeedbackRow>("SELECT * FROM feedbacks WHERE id = ?", [
    Number(res.insertId),
  ]);
  return toFeedback(row!);
}

/** 时间窗口内的提交数（防刷：同用户每日反馈条数上限） */
export async function countRecentFeedbacks(userId: number, windowMs: number): Promise<number> {
  const r = await queryOne<{ c: number }>(
    "SELECT COUNT(*) AS c FROM feedbacks WHERE user_id = ? AND created_at > ?",
    [userId, Date.now() - windowMs]
  );
  return Number(r?.c ?? 0);
}

export async function listFeedbacksByUser(userId: number, limit = 30): Promise<Feedback[]> {
  const rows = await query<FeedbackRow>(
    "SELECT * FROM feedbacks WHERE user_id = ? ORDER BY id DESC LIMIT ?",
    [userId, limit]
  );
  return rows.map(toFeedback);
}

export async function listFeedbacks(limit = 200): Promise<FeedbackWithUser[]> {
  const rows = await query<FeedbackRow & { username: string }>(
    "SELECT f.*, u.username FROM feedbacks f JOIN users u ON f.user_id = u.id ORDER BY f.id DESC LIMIT ?",
    [limit]
  );
  return rows.map((r) => ({ ...toFeedback(r), username: r.username }));
}

export async function getFeedback(id: number): Promise<Feedback | null> {
  const r = await queryOne<FeedbackRow>("SELECT * FROM feedbacks WHERE id = ?", [id]);
  return r ? toFeedback(r) : null;
}

/** 管理员处理反馈：改状态，回复可选（仅在有内容时写入） */
export async function replyFeedback(id: number, reply: string, status?: FeedbackStatus): Promise<void> {
  const sets = ["status = ?", "updated_at = ?"];
  const params: unknown[] = [status ?? "processing", Date.now()];
  if (reply) {
    sets.unshift("reply = ?");
    params.unshift(reply);
  }
  await query(`UPDATE feedbacks SET ${sets.join(", ")} WHERE id = ?`, [...params, id]);
}

/**
 * 反馈补偿点数：整条反馈只补偿一次（幂等），点数走流水 reason='compensation'，ref=feedback:{id}。
 * 返回补偿后的用户余额；反馈不存在或已补偿过返回 null。
 */
export async function compensateFeedback(id: number, points: number): Promise<number | null> {
  return withTx(async (t) => {
    const row = await t.queryOne<FeedbackRow>("SELECT * FROM feedbacks WHERE id = ? FOR UPDATE", [id]);
    if (!row) return null;
    if (row.compensation_points > 0) return null;
    const now = Date.now();
    await t.query(
      "UPDATE feedbacks SET compensation_points = ?, compensated_at = ?, updated_at = ? WHERE id = ?",
      [points, now, now, id]
    );
    return addPoints(row.user_id, points, "compensation", `feedback:${id}`, t);
  });
}

// ---------------- 统计 ----------------

export type ChannelStat = {
  channel: string;
  users: number;
  cardsRedeemed: number;
  paidOrders: number;
  revenueCents: number;
};

export type Stats = {
  trials: number;
  guests: number;
  last24h: { users: number; total: number; done: number; failed: number; unlocks: number; refunded: number };
  queue: {
    lightQueued: number;
    heavyQueued: number;
    processing: number;
    lightConcurrency: number;
    heavyConcurrency: number;
  };
  users: number;
  pointsOutstanding: number;
  cards: number;
  cardPointsOutstanding: number;
  cardsAvailable: number;
  ordersTotal: number;
  ordersPaid: number;
  revenueCents: number;
  jobsTotal: number;
  jobsDone: number;
  jobsFailed: number;
  jobsProcessing: number;
  pointsSpent: number;
  feedbacksTotal: number;
  feedbacksOpen: number;
  byTool: Record<string, { total: number; done: number; failed: number; avgMs: number }>;
  channels: ChannelStat[];
};

/** 渠道引流效果：按注册来源（闲鱼商品缩写等）聚合注册数 / 已兑换卡密数 / 已付订单与收入 */
export async function channelStats(): Promise<ChannelStat[]> {
  const userRows = await query<{ channel: string; c: number }>(
    `SELECT channel, COUNT(*) AS c FROM users WHERE role='user' AND channel IS NOT NULL AND channel != ''
      AND NOT (${trialCondition}) GROUP BY channel`, [NO_PASSWORD_SENTINEL]
  );
  const cardRows = await query<{ channel: string; c: number }>(
    "SELECT channel, COUNT(*) AS c FROM cards WHERE channel IS NOT NULL AND channel != '' AND status = 'used' GROUP BY channel"
  );
  const orderRows = await query<{ channel: string; c: number; rev: number }>(
    "SELECT u.channel AS channel, COUNT(*) AS c, COALESCE(SUM(o.amount_cents), 0) AS rev FROM orders o JOIN users u ON o.user_id = u.id WHERE o.status = 'paid' AND u.channel IS NOT NULL AND u.channel != '' GROUP BY u.channel"
  );
  const map = new Map<string, ChannelStat>();
  const entry = (channel: string): ChannelStat => {
    let e = map.get(channel);
    if (!e) {
      e = { channel, users: 0, cardsRedeemed: 0, paidOrders: 0, revenueCents: 0 };
      map.set(channel, e);
    }
    return e;
  };
  for (const r of userRows) entry(r.channel).users = Number(r.c);
  for (const r of cardRows) entry(r.channel).cardsRedeemed = Number(r.c);
  for (const r of orderRows) {
    const e = entry(r.channel);
    e.paidOrders = Number(r.c);
    e.revenueCents = Number(r.rev);
  }
  return [...map.values()].sort((a, b) => b.users - a.users || b.cardsRedeemed - a.cardsRedeemed);
}

export async function statsOverview(): Promise<Stats> {
  const since = Date.now() - 86400000;
  const [recent] = await query<Stats["last24h"]>(
    `SELECT COUNT(DISTINCT user_id) users, COUNT(*) total, SUM(status='done') done, SUM(status='failed') failed,
       (SELECT COUNT(*) FROM job_unlocks WHERE created_at >= ?) unlocks,
       (SELECT SUM(delta) FROM point_ledger WHERE reason='refund' AND delta > 0 AND created_at >= ?) refunded
     FROM jobs WHERE created_at >= ?`, [since, since, since]
  );
  const [unlockAgg] = await query<{ spent: number }>(
    "SELECT COALESCE(-SUM(delta), 0) spent FROM point_ledger WHERE reason='unlock'"
  );
  const [userAgg] = await query<{ c: number; p: number; trials: number; guests: number }>(
    `SELECT SUM(LEFT(username,6)<>'guest_') c, SUM(LEFT(username,6)='guest_') guests,
      SUM(CASE WHEN ${trialCondition} THEN 1 ELSE 0 END) trials,
      COALESCE(SUM(points),0) p FROM users WHERE role='user'`, [NO_PASSWORD_SENTINEL]
  );
  const [cardAgg] = await query<{ c: number; p: number; avail: number }>(
    "SELECT COUNT(*) AS c, COALESCE(SUM(points), 0) AS p, COALESCE(SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END), 0) AS avail FROM cards"
  );
  const [orderAgg] = await query<{ total: number; paid: number; revenue: number }>(
    "SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END), 0) AS paid, COALESCE(SUM(CASE WHEN status = 'paid' THEN amount_cents ELSE 0 END), 0) AS revenue FROM orders"
  );
  const [jobAgg] = await query<{
    total: number;
    done: number;
    failed: number;
    processing: number;
    spent: number;
  }>(
    "SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END), 0) AS done, COALESCE(SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END), 0) AS failed, COALESCE(SUM(CASE WHEN status IN ('queued','processing') THEN 1 ELSE 0 END), 0) AS processing, COALESCE(SUM(CASE WHEN status = 'done' THEN cost ELSE 0 END), 0) AS spent FROM jobs"
  );
  const [fbAgg] = await query<{ total: number; open: number }>(
    "SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END), 0) AS open FROM feedbacks"
  );
  const [queueAgg] = await query<{ light_queued: number; heavy_queued: number; processing: number }>(
    `SELECT
       COALESCE(SUM(status = 'queued' AND queue_class = 'light'), 0) AS light_queued,
       COALESCE(SUM(status = 'queued' AND queue_class = 'heavy'), 0) AS heavy_queued,
       COALESCE(SUM(status = 'processing'), 0) AS processing
     FROM jobs`
  );
  const toolRows = await query<{
    tool: string;
    total: number;
    done: number;
    failed: number;
    avg_ms: number | null;
  }>(
    `SELECT tool, COUNT(*) AS total,
       COALESCE(SUM(status = 'done'), 0) AS done,
       COALESCE(SUM(status = 'failed'), 0) AS failed,
       AVG(CASE WHEN finished_at IS NOT NULL AND started_at IS NOT NULL THEN finished_at - started_at END) AS avg_ms
     FROM jobs GROUP BY tool`
  );
  const byTool: Stats["byTool"] = {};
  for (const t of toolRows) {
    byTool[t.tool] = {
      total: Number(t.total),
      done: Number(t.done),
      failed: Number(t.failed),
      avgMs: Math.round(Number(t.avg_ms ?? 0)),
    };
  }
  const lightConcurrency = Math.max(1, Math.trunc(Number(process.env.JOB_CONCURRENCY || 2)));
  const heavyConcurrency = Math.min(
    lightConcurrency,
    Math.max(1, Math.trunc(Number(process.env.HEAVY_JOB_CONCURRENCY || 1)))
  );
  return {
    users: Number(userAgg?.c ?? 0),
    trials: Number(userAgg?.trials ?? 0),
    guests: Number(userAgg?.guests ?? 0) - Number(userAgg?.trials ?? 0),
    pointsOutstanding: Number(userAgg?.p ?? 0),
    cards: Number(cardAgg?.c ?? 0),
    cardPointsOutstanding: Number(cardAgg?.p ?? 0),
    cardsAvailable: Number(cardAgg?.avail ?? 0),
    ordersTotal: Number(orderAgg?.total ?? 0),
    ordersPaid: Number(orderAgg?.paid ?? 0),
    revenueCents: Number(orderAgg?.revenue ?? 0),
    jobsTotal: Number(jobAgg?.total ?? 0),
    jobsDone: Number(jobAgg?.done ?? 0),
    jobsFailed: Number(jobAgg?.failed ?? 0),
    jobsProcessing: Number(jobAgg?.processing ?? 0),
    last24h: {
      users: Number(recent?.users ?? 0), total: Number(recent?.total ?? 0), done: Number(recent?.done ?? 0),
      failed: Number(recent?.failed ?? 0), unlocks: Number(recent?.unlocks ?? 0), refunded: Number(recent?.refunded ?? 0),
    },
    queue: {
      lightQueued: Number(queueAgg?.light_queued ?? 0),
      heavyQueued: Number(queueAgg?.heavy_queued ?? 0),
      processing: Number(queueAgg?.processing ?? 0),
      lightConcurrency,
      heavyConcurrency,
    },
    pointsSpent: Number(jobAgg?.spent ?? 0) + Number(unlockAgg?.spent ?? 0),
    feedbacksTotal: Number(fbAgg?.total ?? 0),
    feedbacksOpen: Number(fbAgg?.open ?? 0),
    byTool,
    channels: await channelStats(),
  };
}

// ---------------- 短信验证码 ----------------

export const SMS_CODE_TTL_MS = SMS_CODE_TTL_MINUTES * 60 * 1000;
export const SMS_RESEND_INTERVAL_MS = 60 * 1000;
export const SMS_DAILY_LIMIT_PER_PHONE = 10;
export const SMS_DAILY_LIMIT_PER_IP = 30;
export const SMS_MAX_VERIFY_ATTEMPTS = 5;

/** 发送前的限流检查：同手机号 60s 一条、每日 10 条；同 IP 每日 30 条 */
export async function checkSmsSendAllowed(
  phone: string,
  ip: string
): Promise<{ ok: true } | { ok: false; error: string; retryAfter?: number }> {
  const now = Date.now();
  const last = await queryOne<{ used_at: number | null; created_at: number }>(
    "SELECT used_at, created_at FROM sms_codes WHERE phone = ? ORDER BY id DESC LIMIT 1",
    [phone]
  );
  if (last && last.used_at === null && now - last.created_at < SMS_RESEND_INTERVAL_MS) {
    return {
      ok: false,
      error: "发送太频繁，请稍后再试",
      retryAfter: Math.ceil((SMS_RESEND_INTERVAL_MS - (now - last.created_at)) / 1000),
    };
  }
  const [phoneAgg] = await query<{ c: number }>(
    "SELECT COUNT(*) AS c FROM sms_codes WHERE phone = ? AND created_at > ?",
    [phone, now - 24 * 3600 * 1000]
  );
  if (Number(phoneAgg?.c ?? 0) >= SMS_DAILY_LIMIT_PER_PHONE) {
    return { ok: false, error: "该手机号今日验证码发送次数已达上限" };
  }
  if (ip) {
    const [ipAgg] = await query<{ c: number }>(
      "SELECT COUNT(*) AS c FROM sms_codes WHERE ip = ? AND created_at > ?",
      [ip, now - 24 * 3600 * 1000]
    );
    if (Number(ipAgg?.c ?? 0) >= SMS_DAILY_LIMIT_PER_IP) {
      return { ok: false, error: "操作过于频繁，请明日再试" };
    }
  }
  return { ok: true };
}

/** 保存新验证码（同一手机号只保留最新一条，旧的直接作废） */
export async function saveSmsCode(phone: string, code: string, ip: string): Promise<void> {
  const now = Date.now();
  await withTx(async (t) => {
    await t.query("DELETE FROM sms_codes WHERE phone = ?", [phone]);
    await t.query(
      "INSERT INTO sms_codes (phone, code, ip, attempts, used_at, expires_at, created_at) VALUES (?, ?, ?, 0, NULL, ?, ?)",
      [phone, code, ip || null, now + SMS_CODE_TTL_MS, now]
    );
  });
}

/** 校验验证码：ok = 通过；wrong = 错误/过期；locked = 错误次数过多已作废 */
export async function verifySmsCode(phone: string, code: string): Promise<"ok" | "wrong" | "locked"> {
  const now = Date.now();
  const row = await queryOne<{ id: number; attempts: number }>(
    "SELECT id, attempts FROM sms_codes WHERE phone = ? AND code = ? AND used_at IS NULL AND expires_at > ? ORDER BY id DESC LIMIT 1",
    [phone, code, now]
  );
  if (!row) return "wrong";
  if (Number(row.attempts) >= SMS_MAX_VERIFY_ATTEMPTS) return "locked";
  const res = await execute(
    "UPDATE sms_codes SET used_at = ? WHERE id = ? AND used_at IS NULL AND expires_at > ?",
    [now, row.id, now]
  );
  return Number(res.affectedRows) === 1 ? "ok" : "wrong";
}

/** 记录一次验证失败（防暴力试码） */
export async function recordSmsVerifyFail(phone: string, code: string): Promise<void> {
  await query(
    "UPDATE sms_codes SET attempts = attempts + 1 WHERE phone = ? AND code = ? AND used_at IS NULL AND expires_at > ?",
    [phone, code, Date.now()]
  );
}

/** 清理过期/已用验证码（cleanup 定时任务调用） */
export async function purgeSmsCodes(olderThanMs: number): Promise<number> {
  const res = await execute("DELETE FROM sms_codes WHERE created_at < ?", [Date.now() - olderThanMs]);
  return Number(res.affectedRows);
}

// ---------------- 邮箱验证码 ----------------

export const EMAIL_RESEND_INTERVAL_MS = 60 * 1000;
export const EMAIL_DAILY_LIMIT_PER_EMAIL = 10;
export const EMAIL_DAILY_LIMIT_PER_IP = 30;
export const EMAIL_MAX_VERIFY_ATTEMPTS = 5;

/** 发送前的限流检查：同邮箱 60s 一条、每日 10 条；同 IP 每日 30 条 */
export async function checkEmailSendAllowed(
  email: string,
  ip: string
): Promise<{ ok: true } | { ok: false; error: string; retryAfter?: number }> {
  const now = Date.now();
  const last = await queryOne<{ used_at: number | null; created_at: number }>(
    "SELECT used_at, created_at FROM email_codes WHERE email = ? ORDER BY id DESC LIMIT 1",
    [email]
  );
  if (last && last.used_at === null && now - last.created_at < EMAIL_RESEND_INTERVAL_MS) {
    return {
      ok: false,
      error: "发送太频繁，请稍后再试",
      retryAfter: Math.ceil((EMAIL_RESEND_INTERVAL_MS - (now - last.created_at)) / 1000),
    };
  }
  const [emailAgg] = await query<{ c: number }>(
    "SELECT COUNT(*) AS c FROM email_codes WHERE email = ? AND created_at > ?",
    [email, now - 24 * 3600 * 1000]
  );
  if (Number(emailAgg?.c ?? 0) >= EMAIL_DAILY_LIMIT_PER_EMAIL) {
    return { ok: false, error: "该邮箱今日验证码发送次数已达上限" };
  }
  if (ip) {
    const [ipAgg] = await query<{ c: number }>(
      "SELECT COUNT(*) AS c FROM email_codes WHERE ip = ? AND created_at > ?",
      [ip, now - 24 * 3600 * 1000]
    );
    if (Number(ipAgg?.c ?? 0) >= EMAIL_DAILY_LIMIT_PER_IP) {
      return { ok: false, error: "操作过于频繁，请明日再试" };
    }
  }
  return { ok: true };
}

/** 保存新验证码（同一邮箱只保留最新一条，旧的直接作废） */
export async function saveEmailCode(email: string, code: string, ip: string): Promise<void> {
  const now = Date.now();
  await withTx(async (t) => {
    await t.query("DELETE FROM email_codes WHERE email = ?", [email]);
    await t.query(
      "INSERT INTO email_codes (email, code, ip, attempts, used_at, expires_at, created_at) VALUES (?, ?, ?, 0, NULL, ?, ?)",
      [email, code, ip || null, now + EMAIL_CODE_TTL_MINUTES * 60 * 1000, now]
    );
  });
}

/** 校验验证码：ok = 通过；wrong = 错误/过期；locked = 错误次数过多已作废 */
export async function verifyEmailCode(email: string, code: string): Promise<"ok" | "wrong" | "locked"> {
  const now = Date.now();
  const row = await queryOne<{ id: number; attempts: number }>(
    "SELECT id, attempts FROM email_codes WHERE email = ? AND code = ? AND used_at IS NULL AND expires_at > ? ORDER BY id DESC LIMIT 1",
    [email, code, now]
  );
  if (!row) return "wrong";
  if (Number(row.attempts) >= EMAIL_MAX_VERIFY_ATTEMPTS) return "locked";
  const res = await execute(
    "UPDATE email_codes SET used_at = ? WHERE id = ? AND used_at IS NULL AND expires_at > ?",
    [now, row.id, now]
  );
  return Number(res.affectedRows) === 1 ? "ok" : "wrong";
}

/** 记录一次验证失败（防暴力试码） */
export async function recordEmailVerifyFail(email: string, code: string): Promise<void> {
  await query(
    "UPDATE email_codes SET attempts = attempts + 1 WHERE email = ? AND code = ? AND used_at IS NULL AND expires_at > ?",
    [email, code, Date.now()]
  );
}

/** 清理过期/已用邮箱验证码（cleanup 定时任务调用） */
export async function purgeEmailCodes(olderThanMs: number): Promise<number> {
  const res = await execute("DELETE FROM email_codes WHERE created_at < ?", [Date.now() - olderThanMs]);
  return Number(res.affectedRows);
}

// ---------------- 设置 ----------------

export async function getSetting(key: string): Promise<string | null> {
  const r = await queryOne<{ v: string }>("SELECT setting_value AS v FROM settings WHERE setting_key = ?", [key]);
  return r?.v ?? null;
}

export async function setSetting(key: string, value: string): Promise<void> {
  await query(
    "INSERT INTO settings (setting_key, setting_value, updated_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_at = VALUES(updated_at)",
    [key, value, Date.now()]
  );
}

function readIntSetting(v: string | null, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

/** 首次启动时从环境变量初始化设置项（之后以后台「站点设置」为准） */
async function ensureIntSetting(key: string, envName: string, fallback: number): Promise<void> {
  if (await getSetting(key) !== null) return;
  const envVal = Number(process.env[envName]);
  await setSetting(key, String(Number.isFinite(envVal) && envVal >= 0 ? Math.floor(envVal) : fallback));
}

export async function getSignupBonusPoints(): Promise<number> {
  return readIntSetting(await getSetting("signup_bonus_points"), 2);
}

/** 首次任务成功奖励点数（0 = 关闭） */
export async function getTaskBonusPoints(): Promise<number> {
  return readIntSetting(await getSetting("task_bonus_points"), 0);
}

/** 网站在线购买首充加送点数（0 = 关闭） */
export async function getFirstRechargeBonusPoints(): Promise<number> {
  return readIntSetting(await getSetting("first_recharge_bonus_points"), 0);
}

/** 闲鱼搜索词：站内「点数不足 / 兑换成功」处引导买家回闲鱼搜索复购（空 = 不显示引导） */
export async function getXianyuKeyword(): Promise<string> {
  return (await getSetting("xianyu_keyword"))?.trim() ?? "";
}

// ---------------- 初始化 ----------------

export async function initStore(): Promise<void> {
  await initSchema();
  await ensureAdminUser();
  // 注册直送点数：默认 2（够尝鲜但用不完，配合首任务奖励形成复购节奏）
  await ensureIntSetting("signup_bonus_points", "SIGNUP_BONUS_POINTS", 2);
  await ensureIntSetting("task_bonus_points", "TASK_BONUS_POINTS", 0);
  // 在线购买首充加送：默认 0（关闭）
  await ensureIntSetting("first_recharge_bonus_points", "FIRST_RECHARGE_BONUS_POINTS", 0);
  // 闲鱼搜索词：默认取 XIANYU_KEYWORD 环境变量，为空则站内不显示「回闲鱼复购」引导
  if (await getSetting("xianyu_keyword") === null) {
    await setSetting("xianyu_keyword", (process.env.XIANYU_KEYWORD ?? "").trim().slice(0, 32));
  }
}
