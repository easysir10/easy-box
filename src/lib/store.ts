import crypto from "crypto";
import { execute, initSchema, query, queryOne, withTx, type Tx } from "./db";
import { adminPassword, adminUsername, hashPassword } from "./password";

export type User = {
  id: number;
  username: string;
  passwordHash: string;
  role: "user" | "admin";
  points: number;
  status: "active" | "disabled";
  createdAt: number;
};

export type Card = {
  id: number;
  key: string;
  points: number;
  totalPoints: number;
  status: "active" | "used" | "disabled";
  note?: string;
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
  error?: string;
  cost: number;
  files: JobFile[];
  outputs: JobFile[];
  createdAt: number;
  finishedAt?: number;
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

type UserRow = {
  id: number;
  username: string;
  password_hash: string;
  role: string;
  points: number;
  status: string;
  created_at: number;
};

type CardRow = {
  id: number;
  card_key: string;
  points: number;
  total_points: number;
  status: string;
  note: string | null;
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
  error: string | null;
  cost: number;
  files: unknown;
  outputs: unknown;
  created_at: number;
  finished_at: number | null;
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
    error: r.error ?? undefined,
    cost: r.cost,
    files: parseJson<JobFile[]>(r.files, []),
    outputs: parseJson<JobFile[]>(r.outputs, []),
    createdAt: r.created_at,
    finishedAt: r.finished_at ?? undefined,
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

// ---------------- users ----------------

export async function findUserById(id: number): Promise<User | null> {
  const r = await queryOne<UserRow>("SELECT * FROM users WHERE id = ?", [id]);
  return r ? toUser(r) : null;
}

export async function findUserByUsername(username: string): Promise<User | null> {
  const r = await queryOne<UserRow>("SELECT * FROM users WHERE username = ?", [username]);
  return r ? toUser(r) : null;
}

/** 注册新用户并赠送点数（点数在 settings 里可配置） */
export async function createUser(
  username: string,
  passwordHash: string,
  bonusPoints: number,
  role: "user" | "admin" = "user"
): Promise<User> {
  const now = Date.now();
  return withTx(async (tx) => {
    const res = await tx.execute(
      "INSERT INTO users (username, password_hash, role, points, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'active', ?, ?)",
      [username, passwordHash, role, bonusPoints, now, now]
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
export async function spendPoints(
  userId: number,
  cost: number,
  reason: string,
  ref?: string
): Promise<number | null> {
  return withTx(async (t) => {
    const res = await t.execute(
      "UPDATE users SET points = points - ?, updated_at = ? WHERE id = ? AND points >= ?",
      [cost, Date.now(), userId, cost]
    );
    if (Number(res.affectedRows) !== 1) return null;
    const after = await t.queryOne<{ points: number }>("SELECT points FROM users WHERE id = ?", [userId]);
    const balance = Number(after?.points ?? 0);
    await t.query(
      "INSERT INTO point_ledger (user_id, delta, balance_after, reason, ref, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      [userId, -cost, balance, reason, ref ?? null, Date.now()]
    );
    return balance;
  });
}

export async function listLedger(userId: number, limit = 20): Promise<LedgerEntry[]> {
  const rows = await query<LedgerRow>(
    "SELECT * FROM point_ledger WHERE user_id = ? ORDER BY id DESC LIMIT ?",
    [userId, limit]
  );
  return rows.map(toLedger);
}

// ---------------- 卡密 ----------------

const KEY_CHARS = "2346789ABCDEFGHJKMNPQRSTUVWXYZ";

function genKey(): string {
  const group = () =>
    Array.from({ length: 4 }, () => KEY_CHARS[crypto.randomInt(KEY_CHARS.length)]).join("");
  return `EB-${group()}-${group()}-${group()}`;
}

export async function createCards(count: number, points: number, note?: string): Promise<Card[]> {
  const now = Date.now();
  const made: Card[] = [];
  for (let i = 0; i < count; i++) {
    const key = genKey();
    const res = await execute(
      "INSERT INTO cards (card_key, points, total_points, status, note, created_at) VALUES (?, ?, ?, 'active', ?, ?)",
      [key, points, points, note ?? null, now]
    );
    made.push({
      id: Number(res.insertId),
      key,
      points,
      totalPoints: points,
      status: "active",
      note,
      createdAt: now,
    });
  }
  return made;
}

export async function listCards(limit = 200): Promise<Card[]> {
  const rows = await query<CardRow>("SELECT * FROM cards ORDER BY id DESC LIMIT ?", [limit]);
  return rows.map(toCard);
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
    return { credited: cardRow.points, balance };
  });
}

// ---------------- 任务 ----------------

export async function createJob(job: Omit<Job, "status" | "outputs" | "createdAt">): Promise<Job> {
  const full: Job = { ...job, status: "queued", outputs: [], createdAt: Date.now() };
  await query(
    "INSERT INTO jobs (id, user_id, tool, params, status, cost, files, outputs, created_at) VALUES (?, ?, ?, ?, 'queued', ?, ?, '[]', ?)",
    [
      full.id,
      full.userId,
      full.tool,
      JSON.stringify(full.params),
      full.cost,
      JSON.stringify(full.files),
      full.createdAt,
    ]
  );
  return full;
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
  if (sets.length === 0) return;
  await query(`UPDATE jobs SET ${sets.join(", ")} WHERE id = ?`, [...params, id]);
}

export async function listJobs(limit = 50): Promise<Job[]> {
  const rows = await query<JobRow>("SELECT * FROM jobs ORDER BY created_at DESC, id DESC LIMIT ?", [limit]);
  return rows.map(toJob);
}

export async function listJobsByUser(userId: number, limit = 20): Promise<Job[]> {
  const rows = await query<JobRow>(
    "SELECT * FROM jobs WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ?",
    [userId, limit]
  );
  return rows.map(toJob);
}

/** 已结束且早于 before 时间戳的任务（清理文件用） */
export async function listFinishedJobs(before: number, limit = 500): Promise<Job[]> {
  const rows = await query<JobRow>(
    "SELECT * FROM jobs WHERE status IN ('done','failed') AND COALESCE(finished_at, created_at) < ? LIMIT ?",
    [before, limit]
  );
  return rows.map(toJob);
}

/** 服务重启后，把中断的任务标记为失败并退点 */
export async function recoverJobs(): Promise<number> {
  const rows = await query<JobRow>("SELECT * FROM jobs WHERE status IN ('queued', 'processing')");
  let n = 0;
  for (const r of rows) {
    const job = toJob(r);
    const now = Date.now();
    await query("UPDATE jobs SET status = 'failed', error = ?, finished_at = ? WHERE id = ?", [
      "服务器重启导致任务中断，点数已自动退回",
      now,
      job.id,
    ]);
    await creditPoints(job.userId, job.cost, "refund", job.id);
    n++;
  }
  return n;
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
 */
export async function markOrderPaid(orderNo: string, providerTradeNo?: string): Promise<Order | null> {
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
    return toOrder({
      ...orderRow,
      status: "paid",
      provider_trade_no: providerTradeNo ?? orderNo,
      paid_at: now,
    });
  });
}

// ---------------- 统计 ----------------

export type Stats = {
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
  byTool: Record<string, { total: number; done: number; failed: number }>;
};

export async function statsOverview(): Promise<Stats> {
  const [userAgg] = await query<{ c: number; p: number }>(
    "SELECT COUNT(*) AS c, COALESCE(SUM(points), 0) AS p FROM users"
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
  const toolRows = await query<{ tool: string; total: number; done: number; failed: number }>(
    "SELECT tool, COUNT(*) AS total, COALESCE(SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END), 0) AS done, COALESCE(SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END), 0) AS failed FROM jobs GROUP BY tool"
  );
  const byTool: Stats["byTool"] = {};
  for (const t of toolRows) byTool[t.tool] = { total: Number(t.total), done: Number(t.done), failed: Number(t.failed) };
  return {
    users: Number(userAgg?.c ?? 0),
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
    pointsSpent: Number(jobAgg?.spent ?? 0),
    byTool,
  };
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

// ---------------- 初始化 ----------------

export async function initStore(): Promise<void> {
  await initSchema();
  await ensureAdminUser();
  // 新用户注册赠送点数：首次启动时从环境变量初始化（默认 5，与最低档体验卡面值一致）
  const existing = await getSetting("signup_bonus_points");
  if (existing === null) {
    const envVal = Number(process.env.SIGNUP_BONUS_POINTS);
    const bonus = Number.isFinite(envVal) && envVal >= 0 ? Math.floor(envVal) : 5;
    await setSetting("signup_bonus_points", String(bonus));
  }
}

export async function getSignupBonusPoints(): Promise<number> {
  const v = await getSetting("signup_bonus_points");
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 5;
}
