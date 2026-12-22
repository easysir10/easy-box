import { HEAVY_TOOL_IDS } from "./queuePolicy";
import { rateLimit, releaseRateLimit } from "./rateLimit";

const WINDOW_MS = 24 * 3600 * 1000;

function envLimit(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value >= 1 ? Math.trunc(value) : fallback;
}

export function freeQuotaLimits() {
  return {
    user: envLimit("FREE_JOB_USER_LIMIT", 20),
    ip: envLimit("FREE_JOB_IP_LIMIT", 40),
    heavyUser: envLimit("FREE_HEAVY_USER_LIMIT", 4),
    heavyIp: envLimit("FREE_HEAVY_IP_LIMIT", 6),
    anonymousIp: envLimit("FREE_ANON_IP_LIMIT", 8),
  };
}

function retryText(seconds: number): string {
  if (seconds >= 3600) return `${Math.ceil(seconds / 3600)} 小时`;
  return `${Math.max(1, Math.ceil(seconds / 60))} 分钟`;
}

/**
 * 社区免费版的任务额度。轻量任务计普通额度，重型任务同时计普通额度和重型额度。
 * 计数器为进程内固定窗口，部署方式需保持单实例；重启后计数清零。
 */
export function consumeFreeTaskQuota(input: {
  userId: number;
  ip: string;
  toolId: string;
}):
  | { ok: true }
  | { ok: false; error: string } {
  const limits = freeQuotaLimits();
  const heavy = HEAVY_TOOL_IDS.has(input.toolId);

  const user = rateLimit(`free:v2:user:${input.userId}`, limits.user, WINDOW_MS);
  if (!user.ok) {
    return {
      ok: false,
      error: `今日免费额度已用完（每账号每 24 小时 ${limits.user} 次，约 ${retryText(user.retryAfter)}后恢复）`,
    };
  }

  const ip = rateLimit(`free:v2:ip:${input.ip}`, limits.ip, WINDOW_MS);
  if (!ip.ok) {
    return {
      ok: false,
      error: `当前网络今日免费额度已用完（每 IP 每 24 小时 ${limits.ip} 次，约 ${retryText(ip.retryAfter)}后恢复）`,
    };
  }

  if (!heavy) return { ok: true };

  const heavyUser = rateLimit(`free:v2:heavy:user:${input.userId}`, limits.heavyUser, WINDOW_MS);
  if (!heavyUser.ok) {
    return {
      ok: false,
      error: `今日重任务额度已用完（每账号每 24 小时 ${limits.heavyUser} 次，约 ${retryText(heavyUser.retryAfter)}后恢复）`,
    };
  }

  const heavyIp = rateLimit(`free:v2:heavy:ip:${input.ip}`, limits.heavyIp, WINDOW_MS);
  if (!heavyIp.ok) {
    return {
      ok: false,
      error: `当前网络重任务额度已用完（每 IP 每 24 小时 ${limits.heavyIp} 次，约 ${retryText(heavyIp.retryAfter)}后恢复）`,
    };
  }

  return { ok: true };
}

/** 失败任务返还账号维度的额度。IP 计数未随任务落库，无法可靠定位时不做返还。 */
export function refundFreeTaskQuota(userId: number, toolId: string): void {
  releaseRateLimit(`free:v2:user:${userId}`);
  if (HEAVY_TOOL_IDS.has(toolId)) releaseRateLimit(`free:v2:heavy:user:${userId}`);
}
