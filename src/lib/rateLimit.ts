/**
 * 进程内固定窗口限流：单实例部署足够（重启后计数清零，可接受）。
 * 无 IP 的请求不计数，避免误伤共享桶。
 */
type Window = { count: number; resetAt: number };

const buckets = new Map<string, Window>();

const MAX_BUCKETS = 10000;

export function rateLimit(
  key: string,
  max: number,
  windowMs: number
): { ok: boolean; retryAfter: number } {
  if (!key) return { ok: true, retryAfter: 0 };
  const now = Date.now();
  if (buckets.size > MAX_BUCKETS) {
    for (const [k, w] of buckets) {
      if (w.resetAt <= now) buckets.delete(k);
    }
  }
  const win = buckets.get(key);
  if (!win || win.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfter: 0 };
  }
  win.count += 1;
  if (win.count > max) {
    return { ok: false, retryAfter: Math.ceil((win.resetAt - now) / 1000) };
  }
  return { ok: true, retryAfter: 0 };
}

/** 任务确认失败后返还已计入的额度；不会延长当前窗口。 */
export function releaseRateLimit(key: string, amount = 1): void {
  const win = buckets.get(key);
  if (!win || win.resetAt <= Date.now()) return;
  win.count = Math.max(0, win.count - Math.max(0, amount));
}
