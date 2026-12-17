import crypto from "crypto";
import { cookies } from "next/headers";
import { findUserById, type User } from "./store";
import { adminPassword } from "./password";

export const USER_COOKIE = "tb_session";

const SESSION_TTL_MS = 60 * 60 * 24 * 30 * 1000; // 30 天

function authSecret(): string {
  return process.env.AUTH_SECRET || `easy-box-secret:${adminPassword()}`;
}

function sign(payload: string): string {
  return crypto.createHmac("sha256", authSecret()).update(payload).digest("hex");
}

/** 会话 token 形如 "userId.expiry.hmac"，无状态、服务端可校验 */
export function makeSessionToken(userId: number): string {
  const exp = Date.now() + SESSION_TTL_MS;
  const payload = `${userId}.${exp}`;
  return `${payload}.${sign(payload)}`;
}

function parseSessionToken(token: string): number | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [uid, exp, mac] = parts;
  const payload = `${uid}.${exp}`;
  const expected = sign(payload);
  if (mac.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) {
    return null;
  }
  if (Number(exp) < Date.now()) return null;
  const userId = Number(uid);
  return Number.isInteger(userId) && userId > 0 ? userId : null;
}

export async function currentUser(): Promise<User | null> {
  const store = await cookies();
  const token = store.get(USER_COOKIE)?.value;
  if (!token) return null;
  const userId = parseSessionToken(token);
  if (!userId) return null;
  const user = await findUserById(userId);
  return user && user.status === "active" ? user : null;
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_TTL_MS / 1000,
  };
}

/** 管理员 = users 表里 role='admin' 的账号（首次启动由 ADMIN_USERNAME / ADMIN_PASSWORD 内置） */
export async function isAdmin(): Promise<boolean> {
  const user = await currentUser();
  return user?.role === "admin";
}

export function publicUser(user: User) {
  return { id: user.id, username: user.username, points: user.points, role: user.role };
}

// 密码哈希与管理员初始凭据配置，见 ./password
export { hashPassword, verifyPassword, adminPassword, adminUsername } from "./password";
