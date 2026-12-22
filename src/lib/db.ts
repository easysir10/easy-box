import mysql from "mysql2/promise";
import { HEAVY_TOOL_IDS } from "./queuePolicy";

export type QueryRow = Record<string, unknown>;

let pool: mysql.Pool | null = null;

export function dbConfig() {
  return {
    host: process.env.MYSQL_HOST || "127.0.0.1",
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER || "root",
    password: process.env.MYSQL_PASSWORD || "",
    database: process.env.MYSQL_DATABASE || "easy_box",
    charset: "utf8mb4",
    connectionLimit: 10,
    // MySQL 8 默认 caching_sha2_password 在非 TLS 连接下需要 RSA 公钥检索，
    // mysql2 默认禁用会导致启动直接失败；自托管场景（本机/同机 Docker/宝塔同机）可接受
    allowPublicKeyRetrieval: true,
  };
}

export function getPool(): mysql.Pool {
  if (!pool) {
    pool = mysql.createPool(dbConfig());
  }
  return pool;
}

export async function query<T = QueryRow>(sql: string, params: unknown[] = []): Promise<T[]> {
  const [rows] = await getPool().query(sql, params);
  return rows as T[];
}

export async function queryOne<T = QueryRow>(sql: string, params: unknown[] = []): Promise<T | null> {
  const rows = await query<T>(sql, params);
  return rows[0] ?? null;
}

/** INSERT / UPDATE / DELETE，返回受影响行数与 insertId */
export async function execute(sql: string, params: unknown[] = []): Promise<mysql.ResultSetHeader> {
  const [rows] = await getPool().query(sql, params);
  return rows as mysql.ResultSetHeader;
}

/** 在事务里执行，出错自动回滚并抛出 */
export async function withTx<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const tx: Tx = {
      query: async <R = QueryRow>(sql: string, params: unknown[] = []) => {
        const [rows] = await conn.query(sql, params);
        return rows as R[];
      },
      queryOne: async <R = QueryRow>(sql: string, params: unknown[] = []) => {
        const [rows] = await conn.query(sql, params);
        return (rows as R[])[0] ?? null;
      },
      execute: async (sql: string, params: unknown[] = []) => {
        const [rows] = await conn.query(sql, params);
        return rows as mysql.ResultSetHeader;
      },
    };
    const result = await fn(tx);
    await conn.commit();
    return result;
  } catch (e) {
    try {
      await conn.rollback();
    } catch {
      // 连接已失效时忽略回滚错误
    }
    throw e;
  } finally {
    conn.release();
  }
}

export type Tx = {
  query: typeof query;
  queryOne: typeof queryOne;
  execute: typeof execute;
};

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(16) NOT NULL DEFAULT 'user',
    points INT NOT NULL DEFAULT 0,
    status VARCHAR(16) NOT NULL DEFAULT 'active',
    channel VARCHAR(32) NULL,
    signup_ip VARCHAR(64) NULL,
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS cards (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    card_key VARCHAR(64) NOT NULL UNIQUE,
    points INT NOT NULL,
    total_points INT NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'active',
    note VARCHAR(64),
    channel VARCHAR(32) NULL,
    redeemed_by BIGINT UNSIGNED NULL,
    redeemed_at BIGINT NULL,
    created_at BIGINT NOT NULL,
    INDEX idx_cards_status (status)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS jobs (
    id CHAR(36) PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    tool VARCHAR(64) NOT NULL,
    params JSON NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'queued',
    queue_class VARCHAR(16) NOT NULL DEFAULT 'light',
    visitor_id VARCHAR(64) NULL,
    error VARCHAR(500),
    cost INT NOT NULL,
    billing_snapshot JSON NULL,
    files JSON NULL,
    outputs JSON NULL,
    created_at BIGINT NOT NULL,
    started_at BIGINT NULL,
    finished_at BIGINT NULL,
    attempts INT NOT NULL DEFAULT 0,
    INDEX idx_jobs_user (user_id),
    INDEX idx_jobs_status (status),
    INDEX idx_jobs_queue (status, queue_class, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS orders (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    order_no VARCHAR(32) NOT NULL UNIQUE,
    user_id BIGINT UNSIGNED NOT NULL,
    package_id VARCHAR(32) NOT NULL,
    points INT NOT NULL,
    amount_cents INT NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'pending',
    provider VARCHAR(32) NOT NULL DEFAULT 'mock',
    provider_trade_no VARCHAR(64) NULL,
    paid_at BIGINT NULL,
    created_at BIGINT NOT NULL,
    INDEX idx_orders_user (user_id),
    INDEX idx_orders_status (status)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS point_ledger (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    delta INT NOT NULL,
    balance_after INT NOT NULL,
    reason VARCHAR(32) NOT NULL,
    ref VARCHAR(64) NULL,
    created_at BIGINT NOT NULL,
    INDEX idx_ledger_user (user_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS sms_codes (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    phone VARCHAR(20) NOT NULL,
    code VARCHAR(6) NOT NULL,
    ip VARCHAR(64) NULL,
    attempts INT NOT NULL DEFAULT 0,
    used_at BIGINT NULL,
    expires_at BIGINT NOT NULL,
    created_at BIGINT NOT NULL,
    INDEX idx_sms_phone (phone, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS email_codes (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(255) NOT NULL,
    code VARCHAR(6) NOT NULL,
    ip VARCHAR(64) NULL,
    attempts INT NOT NULL DEFAULT 0,
    used_at BIGINT NULL,
    expires_at BIGINT NOT NULL,
    created_at BIGINT NOT NULL,
    INDEX idx_email_codes_email (email, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS settings (
    setting_key VARCHAR(64) PRIMARY KEY,
    setting_value VARCHAR(255) NOT NULL,
    updated_at BIGINT NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  // 用户反馈 / 建议：type = bug（问题反馈，可补偿点数）| suggestion（功能建议）
  `CREATE TABLE IF NOT EXISTS feedbacks (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    type VARCHAR(16) NOT NULL DEFAULT 'bug',
    tool VARCHAR(64) NULL,
    content TEXT NOT NULL,
    contact VARCHAR(64) NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'open',
    reply TEXT NULL,
    compensation_points INT NOT NULL DEFAULT 0,
    compensated_at BIGINT NULL,
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL,
    INDEX idx_feedbacks_user (user_id),
    INDEX idx_feedbacks_status (status)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  // 免费预览工具的「解锁高清」记录：job_id 主键天然防并发重复解锁/重复扣点
  `CREATE TABLE IF NOT EXISTS job_unlocks (
    job_id CHAR(36) PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    created_at BIGINT NOT NULL,
    INDEX idx_job_unlocks_user (user_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  // 分片上传会话：分片文件在 .data/chunks/<id>/，完成后在事务内标记 used，24 小时未完成自动过期
  `CREATE TABLE IF NOT EXISTS upload_sessions (
    id CHAR(36) PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    tool VARCHAR(64) NOT NULL,
    filename VARCHAR(255) NOT NULL,
    size BIGINT UNSIGNED NOT NULL,
    chunk_size INT NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'open',
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL,
    expires_at BIGINT NOT NULL,
    INDEX idx_upload_sessions_user (user_id, status),
    INDEX idx_upload_sessions_expires (status, expires_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  // 匿名访客 ID + 必要业务事件，用于转化漏斗；不保存 IP、文件内容或联系方式
  `CREATE TABLE IF NOT EXISTS analytics_events (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    visitor_id VARCHAR(64) NULL,
    user_id BIGINT UNSIGNED NULL,
    event VARCHAR(32) NOT NULL,
    tool VARCHAR(64) NULL,
    path VARCHAR(160) NULL,
    channel VARCHAR(32) NULL,
    meta JSON NULL,
    created_at BIGINT NOT NULL,
    INDEX idx_events_created (created_at),
    INDEX idx_events_event_tool (event, tool, created_at),
    INDEX idx_events_visitor (visitor_id, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
];

let schemaReady: Promise<void> | null = null;

/** 幂等建表 + 轻量列迁移，服务启动时调用一次 */
export function initSchema(): Promise<void> {
  if (!schemaReady) {
    schemaReady = (async () => {
      for (const ddl of SCHEMA) {
        await query(ddl);
      }
      // 旧版本表没有 role 列（管理员账号体系引入前），补上
      const roleCol = await queryOne<{ c: number }>(
        `SELECT COUNT(*) AS c FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'role'`
      );
      if (Number(roleCol?.c ?? 0) === 0) {
        await query("ALTER TABLE users ADD COLUMN role VARCHAR(16) NOT NULL DEFAULT 'user' AFTER password_hash");
      }
      // 邮箱即账号：username 列从 32 加宽到 255 以容纳邮箱地址
      const usernameCol = await queryOne<{ c: number }>(
        `SELECT COUNT(*) AS c FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'username' AND CHARACTER_MAXIMUM_LENGTH >= 255`
      );
      if (Number(usernameCol?.c ?? 0) === 0) {
        await query("ALTER TABLE users MODIFY username VARCHAR(255) NOT NULL");
      }
      // 渠道归因（闲鱼引流统计）：users.channel = 注册来源，users.signup_ip = 防薅羊毛，cards.channel = 卡密投放渠道
      for (const m of [
        { table: "users", column: "channel", ddl: "ALTER TABLE users ADD COLUMN channel VARCHAR(32) NULL AFTER status" },
        { table: "users", column: "signup_ip", ddl: "ALTER TABLE users ADD COLUMN signup_ip VARCHAR(64) NULL AFTER channel" },
        { table: "cards", column: "channel", ddl: "ALTER TABLE cards ADD COLUMN channel VARCHAR(32) NULL AFTER note" },
        { table: "jobs", column: "queue_class", ddl: "ALTER TABLE jobs ADD COLUMN queue_class VARCHAR(16) NOT NULL DEFAULT 'light' AFTER status" },
        { table: "jobs", column: "visitor_id", ddl: "ALTER TABLE jobs ADD COLUMN visitor_id VARCHAR(64) NULL AFTER queue_class" },
        { table: "jobs", column: "started_at", ddl: "ALTER TABLE jobs ADD COLUMN started_at BIGINT NULL AFTER created_at" },
        { table: "jobs", column: "attempts", ddl: "ALTER TABLE jobs ADD COLUMN attempts INT NOT NULL DEFAULT 0 AFTER finished_at" },
        { table: "jobs", column: "billing_snapshot", ddl: "ALTER TABLE jobs ADD COLUMN billing_snapshot JSON NULL AFTER cost" },
      ]) {
        const col = await queryOne<{ c: number }>(
          `SELECT COUNT(*) AS c FROM INFORMATION_SCHEMA.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
          [m.table, m.column]
        );
        if (Number(col?.c ?? 0) === 0) {
          await query(m.ddl);
        }
      }
      const queueIndex = await queryOne<{ c: number }>(
        `SELECT COUNT(*) AS c FROM INFORMATION_SCHEMA.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'jobs' AND INDEX_NAME = 'idx_jobs_queue'`
      );
      if (Number(queueIndex?.c ?? 0) === 0) {
        await query("CREATE INDEX idx_jobs_queue ON jobs (status, queue_class, created_at)");
      }
      // 旧版本的排队任务没有 queue_class，启动时按工具的默认队列补齐。
      await query(
        `UPDATE jobs SET queue_class = 'heavy' WHERE queue_class = 'light' AND tool IN (${[...HEAVY_TOOL_IDS].map(() => "?").join(",")})`,
        [...HEAVY_TOOL_IDS]
      );
    })().catch((e) => {
      schemaReady = null;
      throw e;
    });
  }
  return schemaReady;
}
