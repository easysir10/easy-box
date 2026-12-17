import crypto from "crypto";

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 32).toString("hex");
  return `scrypt:${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hash] = parts;
  const candidate = crypto.scryptSync(password, salt, 32).toString("hex");
  return candidate.length === hash.length && crypto.timingSafeEqual(Buffer.from(candidate), Buffer.from(hash));
}

export function adminUsername(): string {
  return process.env.ADMIN_USERNAME || "admin";
}

/** 部署时内置的管理员初始密码，启动时写入/同步到管理员账号 */
export function adminPassword(): string {
  return process.env.ADMIN_PASSWORD || "admin123";
}
