import crypto from "crypto";
import { cookies } from "next/headers";
import { findUserById, isGuestUsername, transferTrialJobs, type User } from "./store";
import { adminPassword, hasPasswordHash } from "./password";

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

export async function switchAccount(req: Request, target: User) {
  if (target.role === "user" && req.headers.get("X-Transfer-Trial") === "yes") {
    const current = await currentUser();
    if (current) await transferTrialJobs(current.id, target.id);
  }
  (await cookies()).set(USER_COOKIE, makeSessionToken(target.id), sessionCookieOptions());
}

/** 管理员 = users 表里 role='admin' 的账号（首次启动由 ADMIN_USERNAME / ADMIN_PASSWORD 内置） */
export async function isAdmin(): Promise<boolean> {
  const user = await currentUser();
  return user?.role === "admin";
}

export function publicUser(user: User) {
  return {
    id: user.id,
    username: maskIdentity(user.username),
    points: user.points,
    role: user.role,
    hasPassword: hasPasswordHash(user.passwordHash),
    isGuest: isGuestUsername(user.username),
  };
}

/** 邮箱/手机号即账号：对外展示脱敏（a***@qq.com、138****1234），管理员后台列表仍可见完整值 */
function maskIdentity(username: string): string {
  if (/^1\d{10}$/.test(username)) {
    return username.replace(/^(\d{3})\d{4}(\d{4})$/, "$1****$2");
  }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(username)) {
    const at = username.indexOf("@");
    return `${username.slice(0, 1)}***${username.slice(at)}`;
  }
  return username;
}

/** 客户端真实 IP：取 X-Forwarded-For 末段（自有反代 proxy_add_x_forwarded_for 追加的真实来源），
 *  首段可被客户端伪造，不能用于限流；反代必须把真实 IP 追加到 XFF（nginx 默认行为即如此） */
export function clientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1]!.slice(0, 64);
  }
  return (req.headers.get("x-real-ip") ?? "").trim().slice(0, 64);
}

// 密码哈希与管理员初始凭据配置，见 ./password
export { hashPassword, verifyPassword, adminPassword, adminUsername, NO_PASSWORD_SENTINEL, hasPasswordHash } from "./password";
