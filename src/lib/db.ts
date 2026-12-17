import mysql from "mysql2/promise";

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
    username VARCHAR(32) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(16) NOT NULL DEFAULT 'user',
    points INT NOT NULL DEFAULT 0,
    status VARCHAR(16) NOT NULL DEFAULT 'active',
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
    error VARCHAR(500),
    cost INT NOT NULL,
    files JSON NULL,
    outputs JSON NULL,
    created_at BIGINT NOT NULL,
    finished_at BIGINT NULL,
    INDEX idx_jobs_user (user_id),
    INDEX idx_jobs_status (status)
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
  `CREATE TABLE IF NOT EXISTS settings (
    setting_key VARCHAR(64) PRIMARY KEY,
    setting_value VARCHAR(255) NOT NULL,
    updated_at BIGINT NOT NULL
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
    })().catch((e) => {
      schemaReady = null;
      throw e;
    });
  }
  return schemaReady;
}
