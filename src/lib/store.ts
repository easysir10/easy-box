import fs from "fs";
import path from "path";
import crypto from "crypto";

export const DATA_DIR = path.join(process.cwd(), ".data");
export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
export const OUTPUT_DIR = path.join(DATA_DIR, "outputs");
const DB_PATH = path.join(DATA_DIR, "db.json");

export type Card = {
  id: string;
  key: string;
  token: string;
  points: number;
  totalPoints: number;
  createdAt: number;
  disabled?: boolean;
  note?: string;
};

export type JobFile = { name: string; size: number };

export type Job = {
  id: string;
  cardId: string;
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

type DB = { cards: Card[]; jobs: Job[] };

let db: DB = { cards: [], jobs: [] };
let saveChain: Promise<void> = Promise.resolve();

export function persist(): Promise<void> {
  saveChain = saveChain.then(() => {
    const tmp = DB_PATH + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, DB_PATH);
  });
  return saveChain;
}

export function initStore() {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  if (fs.existsSync(DB_PATH)) {
    db = JSON.parse(fs.readFileSync(DB_PATH, "utf8"));
  }
}

export function flushSave(): Promise<void> {
  return saveChain;
}

const KEY_CHARS = "2346789ABCDEFGHJKMNPQRSTUVWXYZ";

function genKey(): string {
  const group = () =>
    Array.from({ length: 4 }, () => KEY_CHARS[crypto.randomInt(KEY_CHARS.length)]).join("");
  return `EB-${group()}-${group()}-${group()}`;
}

function makeCard(points: number, note?: string): Card {
  return {
    id: crypto.randomUUID(),
    key: genKey(),
    token: crypto.randomBytes(24).toString("hex"),
    points,
    totalPoints: points,
    createdAt: Date.now(),
    note,
  };
}

export function createCards(count: number, points: number, note?: string): Card[] {
  const made: Card[] = [];
  for (let i = 0; i < count; i++) made.push(makeCard(points, note));
  db.cards.push(...made);
  void persist();
  return made;
}

export function findCardByKey(key: string): Card | null {
  const k = key.trim().toUpperCase();
  return db.cards.find((c) => c.key === k) ?? null;
}

export function findCardByToken(token: string): Card | null {
  return db.cards.find((c) => c.token === token) ?? null;
}

export function getCard(cardId: string): Card | null {
  return db.cards.find((c) => c.id === cardId) ?? null;
}

/** delta 为负数表示退点 */
export function spendPoints(cardId: string, delta: number): Card | null {
  const card = getCard(cardId);
  if (!card) return null;
  card.points = Math.max(0, card.points + delta);
  void persist();
  return card;
}

export function listCards(limit = 200): Card[] {
  return [...db.cards].sort((a, b) => b.createdAt - a.createdAt).slice(0, limit);
}

export function createJob(job: Omit<Job, "id" | "status" | "outputs" | "createdAt">): Job {
  const full: Job = { ...job, id: crypto.randomUUID(), status: "queued", outputs: [], createdAt: Date.now() };
  db.jobs.push(full);
  void persist();
  return full;
}

export function getJob(id: string): Job | null {
  return db.jobs.find((j) => j.id === id) ?? null;
}

export function updateJob(id: string, patch: Partial<Job>) {
  const job = getJob(id);
  if (!job) return;
  Object.assign(job, patch);
  void persist();
}

export function allJobs(): Job[] {
  return db.jobs;
}

export type Stats = {
  cards: number;
  pointsOutstanding: number;
  jobsTotal: number;
  jobsDone: number;
  jobsFailed: number;
  jobsProcessing: number;
  pointsSpent: number;
  byTool: Record<string, { total: number; done: number; failed: number }>;
};

export function statsOverview(): Stats {
  const stats: Stats = {
    cards: db.cards.length,
    pointsOutstanding: db.cards.reduce((s, c) => s + c.points, 0),
    jobsTotal: db.jobs.length,
    jobsDone: 0,
    jobsFailed: 0,
    jobsProcessing: 0,
    pointsSpent: 0,
    byTool: {},
  };
  for (const j of db.jobs) {
    const t = (stats.byTool[j.tool] ??= { total: 0, done: 0, failed: 0 });
    t.total++;
    if (j.status === "done") {
      stats.jobsDone++;
      t.done++;
      stats.pointsSpent += j.cost;
    } else if (j.status === "failed") {
      stats.jobsFailed++;
      t.failed++;
    } else {
      stats.jobsProcessing++;
    }
  }
  return stats;
}

export function listJobs(limit = 50): Job[] {
  return [...db.jobs].sort((a, b) => b.createdAt - a.createdAt).slice(0, limit);
}

/** 服务重启后，把中断的任务标记为失败并退点 */
export function recoverJobs() {
  let n = 0;
  for (const j of db.jobs) {
    if (j.status === "queued" || j.status === "processing") {
      j.status = "failed";
      j.error = "服务器重启导致任务中断，点数已自动退回";
      j.finishedAt = Date.now();
      spendPoints(j.cardId, -j.cost);
      n++;
    }
  }
  if (n > 0) void persist();
}
