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

/** 验证码注册的账号初始密码栏存非 scrypt 值（视为未设置密码） */
export const NO_PASSWORD_SENTINEL = "nopassword";

export function hasPasswordHash(stored: string): boolean {
  return stored.startsWith("scrypt:");
}

export function adminUsername(): string {
  return process.env.ADMIN_USERNAME || "admin";
}

/** 开发环境允许便捷默认值；生产环境启动时会拒绝空值、默认值和过短密码。 */
export function adminPassword(): string {
  return process.env.ADMIN_PASSWORD || (process.env.NODE_ENV === "production" ? "" : "admin123");
}

export function assertSecureProductionConfig(): void {
  if (process.env.NODE_ENV !== "production") return;
  const admin = process.env.ADMIN_PASSWORD ?? "";
  const secret = process.env.AUTH_SECRET ?? "";
  const problems: string[] = [];
  if (admin === "admin123" || admin.length < 12) problems.push("ADMIN_PASSWORD 至少 12 位且不能使用默认值");
  if (secret.length < 32 || secret === "change-me-to-a-long-random-string") {
    problems.push("AUTH_SECRET 至少 32 位随机字符且不能使用示例值");
  }
  if (problems.length) {
    throw new Error(`生产环境安全配置不完整：${problems.join("；")}`);
  }
}
