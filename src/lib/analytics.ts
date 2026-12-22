import { execute, query, queryOne } from "./db";
import { getTool } from "./pricing";

const SERVER_EVENTS = new Set([
  "page_view",
  "file_selected",
  "task_submitted",
  "preview_done",
  "job_done",
  "job_failed",
  "unlock_success",
  "card_redeemed",
]);

export const CLIENT_EVENTS = new Set(["page_view", "file_selected"]);

function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/[\x00-\x1f\x7f]/g, "").trim();
  return text ? text.slice(0, max) : null;
}

function sanitizePath(value: unknown): string | null {
  const text = cleanText(value, 300);
  if (!text || !text.startsWith("/")) return null;
  return text.split(/[?#]/)[0]!.slice(0, 160) || "/";
}

export function visitorIdFromRequest(req: Request): string | null {
  const raw = req.headers.get("cookie") ?? "";
  for (const part of raw.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name !== "eb_vid") continue;
    let decoded = "";
    try {
      decoded = decodeURIComponent(rest.join("="));
    } catch {
      return null;
    }
    const value = cleanText(decoded, 64);
    return value && /^[A-Za-z0-9_-]{8,64}$/.test(value) ? value : null;
  }
  return null;
}

export function channelFromRequest(req: Request): string | null {
  const raw = req.headers.get("cookie") ?? "";
  for (const part of raw.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name !== "eb_ch") continue;
    try {
      return cleanText(decodeURIComponent(rest.join("=")), 32);
    } catch {
      return null;
    }
  }
  return null;
}

export async function trackEvent(input: {
  event: string;
  visitorId?: string | null;
  userId?: number | null;
  tool?: string | null;
  path?: string | null;
  channel?: string | null;
  meta?: Record<string, unknown> | null;
}): Promise<void> {
  if (!SERVER_EVENTS.has(input.event)) return;
  const path = sanitizePath(input.path);
  let tool = input.tool && getTool(input.tool) ? input.tool : null;
  if (!tool && input.event === "page_view" && path && /^\/tools\/[^/]+/.test(path)) {
    const candidate = path.split("/")[2];
    if (candidate && getTool(candidate)) tool = candidate;
  }
  let meta: string | null = null;
  if (input.meta) {
    try {
      const json = JSON.stringify(input.meta);
      if (json.length <= 1500) meta = json;
    } catch {
      meta = null;
    }
  }
  try {
    await execute(
      `INSERT INTO analytics_events
        (visitor_id, user_id, event, tool, path, channel, meta, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        cleanText(input.visitorId, 64),
        Number.isFinite(input.userId) ? input.userId : null,
        input.event,
        tool,
        path,
        cleanText(input.channel, 32),
        meta,
        Date.now(),
      ]
    );
  } catch (e) {
    // 统计失败不能影响下单、任务提交或处理主流程。
    console.error("analytics track failed:", e);
  }
}

export type FunnelStage = {
  key: "visit" | "tool_view" | "file_selected" | "task_submitted" | "completed" | "unlocked" | "redeemed";
  label: string;
  visitors: number;
  events: number;
  fromPrev: number | null;
  fromStart: number | null;
};

export type FunnelToolRow = {
  tool: string;
  name: string;
  toolViews: number;
  fileSelected: number;
  submitted: number;
  completed: number;
  unlocked: number;
  failed: number;
  avgMs: number;
};

export type FunnelDay = {
  day: string;
  visits: number;
  toolViews: number;
  submitted: number;
  completed: number;
  unlocked: number;
};

export type FunnelChannel = {
  channel: string;
  visitors: number;
  toolViews: number;
  submitted: number;
  completed: number;
  unlocked: number;
  redeemed: number;
};

export type FunnelStats = {
  days: number;
  since: number;
  returningVisitors: number;
  stages: FunnelStage[];
  byTool: FunnelToolRow[];
  daily: FunnelDay[];
  channels: FunnelChannel[];
  business: {
    paidOrders: number;
    revenueCents: number;
    cardsRedeemed: number;
    cardPoints: number;
    refunds: number;
    refundedPoints: number;
  };
};

export async function analyticsFunnel(inputDays = 7): Promise<FunnelStats> {
  const days = Math.min(90, Math.max(1, Math.trunc(Number(inputDays) || 7)));
  const since = Date.now() - days * 24 * 3600 * 1000;
  const visitorKey =
    "COALESCE(visitor_id, CASE WHEN user_id IS NOT NULL THEN CONCAT('u:', user_id) ELSE CONCAT('e:', id) END)";

  async function count(where: string, args: unknown[] = []) {
    const row = await queryOne<{ visitors: number; events: number }>(
      `SELECT COUNT(DISTINCT ${visitorKey}) AS visitors, COUNT(*) AS events
       FROM analytics_events WHERE created_at >= ? AND ${where}`,
      [since, ...args]
    );
    return { visitors: Number(row?.visitors ?? 0), events: Number(row?.events ?? 0) };
  }

  const rawStages: Array<Omit<FunnelStage, "fromPrev" | "fromStart">> = [
    { key: "visit", label: "访问网站", ...(await count("event = 'page_view'")) },
    { key: "tool_view", label: "打开工具", ...(await count("event = 'page_view' AND tool IS NOT NULL")) },
    { key: "file_selected", label: "选择文件", ...(await count("event = 'file_selected'")) },
    { key: "task_submitted", label: "提交任务", ...(await count("event = 'task_submitted'")) },
    { key: "completed", label: "处理完成", ...(await count("event IN ('job_done','preview_done')")) },
    { key: "unlocked", label: "解锁结果", ...(await count("event = 'unlock_success'")) },
    { key: "redeemed", label: "兑换卡密", ...(await count("event = 'card_redeemed'")) },
  ];
  const startVisitors = rawStages[0]!.visitors;
  const stages: FunnelStage[] = rawStages.map((stage, i) => ({
    ...stage,
    fromPrev: i === 0 ? null : rawStages[i - 1]!.visitors > 0
      ? Math.round((stage.visitors / rawStages[i - 1]!.visitors) * 1000) / 10
      : 0,
    fromStart: i === 0 ? 100 : startVisitors > 0
      ? Math.round((stage.visitors / startVisitors) * 1000) / 10
      : 0,
  }));

  const returning = await queryOne<{ visitors: number }>(
    `SELECT COUNT(*) AS visitors FROM (
       SELECT visitor_id AS vk
       FROM analytics_events
       WHERE created_at >= ? AND event = 'page_view' AND visitor_id IS NOT NULL
       GROUP BY visitor_id
       HAVING COUNT(DISTINCT FLOOR(created_at / 86400000)) >= 2
     ) t`,
    [since]
  );

  const rows = await query<{
    tool: string;
    tool_views: number;
    file_selected: number;
    submitted: number;
    completed: number;
    unlocked: number;
  }>(
    `SELECT tool,
       COUNT(DISTINCT CASE WHEN event = 'page_view' THEN vk END) AS tool_views,
       COUNT(DISTINCT CASE WHEN event = 'file_selected' THEN vk END) AS file_selected,
       COUNT(DISTINCT CASE WHEN event = 'task_submitted' THEN vk END) AS submitted,
       COUNT(DISTINCT CASE WHEN event IN ('job_done','preview_done') THEN vk END) AS completed,
       COUNT(DISTINCT CASE WHEN event = 'unlock_success' THEN vk END) AS unlocked
     FROM (
       SELECT tool, event, ${visitorKey} AS vk
       FROM analytics_events
       WHERE created_at >= ? AND tool IS NOT NULL
     ) e
     GROUP BY tool`,
    [since]
  );
  const jobRows = await query<{ tool: string; failed: number; avg_ms: number | null }>(
    `SELECT tool, COALESCE(SUM(status = 'failed'), 0) AS failed,
       AVG(CASE WHEN finished_at IS NOT NULL AND started_at IS NOT NULL THEN finished_at - started_at END) AS avg_ms
     FROM jobs WHERE created_at >= ? GROUP BY tool`,
    [since]
  );
  const jobMap = new Map(jobRows.map((r) => [r.tool, r]));
  const byTool: FunnelToolRow[] = rows
    .map((r) => {
      const jobRow = jobMap.get(r.tool);
      return {
        tool: r.tool,
        name: getTool(r.tool)?.name ?? r.tool,
        toolViews: Number(r.tool_views ?? 0),
        fileSelected: Number(r.file_selected ?? 0),
        submitted: Number(r.submitted ?? 0),
        completed: Number(r.completed ?? 0),
        unlocked: Number(r.unlocked ?? 0),
        failed: Number(jobRow?.failed ?? 0),
        avgMs: Math.round(Number(jobRow?.avg_ms ?? 0)),
      };
    })
    .sort((a, b) => b.toolViews - a.toolViews || b.submitted - a.submitted);

  const dayRows = await query<{
    bucket: number;
    visits: number;
    tool_views: number;
    submitted: number;
    completed: number;
    unlocked: number;
  }>(
    `SELECT bucket,
       COUNT(DISTINCT CASE WHEN event = 'page_view' THEN vk END) AS visits,
       COUNT(DISTINCT CASE WHEN event = 'page_view' AND tool IS NOT NULL THEN vk END) AS tool_views,
       COUNT(DISTINCT CASE WHEN event = 'task_submitted' THEN vk END) AS submitted,
       COUNT(DISTINCT CASE WHEN event IN ('job_done','preview_done') THEN vk END) AS completed,
       COUNT(DISTINCT CASE WHEN event = 'unlock_success' THEN vk END) AS unlocked
     FROM (
       SELECT FLOOR((created_at + 28800000) / 86400000) AS bucket, event, tool, ${visitorKey} AS vk
       FROM analytics_events
       WHERE created_at >= ?
     ) e
     GROUP BY bucket`,
    [since]
  );
  const dayMap = new Map(dayRows.map((r) => [Number(r.bucket), r]));
  const todayBucket = Math.floor((Date.now() + 28800000) / 86400000);
  const daily: FunnelDay[] = Array.from({ length: days }, (_, i) => {
    const bucket = todayBucket - (days - 1 - i);
    const r = dayMap.get(bucket);
    return {
      day: new Date(bucket * 86400000).toISOString().slice(5, 10),
      visits: Number(r?.visits ?? 0),
      toolViews: Number(r?.tool_views ?? 0),
      submitted: Number(r?.submitted ?? 0),
      completed: Number(r?.completed ?? 0),
      unlocked: Number(r?.unlocked ?? 0),
    };
  });

  const channelRows = await query<{
    channel: string | null;
    visitors: number;
    tool_views: number;
    submitted: number;
    completed: number;
    unlocked: number;
    redeemed: number;
  }>(
    `SELECT channel,
       COUNT(DISTINCT CASE WHEN event = 'page_view' THEN vk END) AS visitors,
       COUNT(DISTINCT CASE WHEN event = 'page_view' AND tool IS NOT NULL THEN vk END) AS tool_views,
       COUNT(DISTINCT CASE WHEN event = 'task_submitted' THEN vk END) AS submitted,
       COUNT(DISTINCT CASE WHEN event IN ('job_done','preview_done') THEN vk END) AS completed,
       COUNT(DISTINCT CASE WHEN event = 'unlock_success' THEN vk END) AS unlocked,
       COUNT(DISTINCT CASE WHEN event = 'card_redeemed' THEN vk END) AS redeemed
     FROM (
       SELECT channel, event, tool, ${visitorKey} AS vk
       FROM analytics_events
       WHERE created_at >= ?
     ) e
     GROUP BY channel`,
    [since]
  );
  const channels: FunnelChannel[] = channelRows
    .map((r) => ({
      channel: r.channel || "直接/未归因",
      visitors: Number(r.visitors ?? 0),
      toolViews: Number(r.tool_views ?? 0),
      submitted: Number(r.submitted ?? 0),
      completed: Number(r.completed ?? 0),
      unlocked: Number(r.unlocked ?? 0),
      redeemed: Number(r.redeemed ?? 0),
    }))
    .sort((a, b) => b.visitors - a.visitors || b.submitted - a.submitted);

  const orderAgg = await queryOne<{ c: number; revenue: number }>(
    "SELECT COUNT(*) AS c, COALESCE(SUM(amount_cents), 0) AS revenue FROM orders WHERE status = 'paid' AND COALESCE(paid_at, created_at) >= ?",
    [since]
  );
  const cardAgg = await queryOne<{ c: number; points: number }>(
    "SELECT COUNT(*) AS c, COALESCE(SUM(total_points), 0) AS points FROM cards WHERE status = 'used' AND redeemed_at >= ?",
    [since]
  );
  const refundAgg = await queryOne<{ c: number; points: number }>(
    "SELECT COUNT(*) AS c, COALESCE(SUM(delta), 0) AS points FROM point_ledger WHERE reason = 'refund' AND delta > 0 AND created_at >= ?",
    [since]
  );

  return {
    days,
    since,
    returningVisitors: Number(returning?.visitors ?? 0),
    stages,
    byTool,
    daily,
    channels,
    business: {
      paidOrders: Number(orderAgg?.c ?? 0),
      revenueCents: Number(orderAgg?.revenue ?? 0),
      cardsRedeemed: Number(cardAgg?.c ?? 0),
      cardPoints: Number(cardAgg?.points ?? 0),
      refunds: Number(refundAgg?.c ?? 0),
      refundedPoints: Number(refundAgg?.points ?? 0),
    },
  };
}

export async function purgeAnalyticsEvents(before: number): Promise<number> {
  const res = await execute("DELETE FROM analytics_events WHERE created_at < ? LIMIT 10000", [before]);
  return Number(res.affectedRows);
}
