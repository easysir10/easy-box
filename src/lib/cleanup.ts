import fs from "fs";
import path from "path";
import { clearJobFiles, listFinishedJobs, purgeEmailCodes, purgeSmsCodes } from "./store";
import { jobOutputDir, jobUploadDir, OUTPUT_DIR, UPLOAD_DIR } from "./files";
import { purgeAnalyticsEvents } from "./analytics";
import { cleanupExpiredUploads } from "./uploads";

const RETAIN_MS = 24 * 3600 * 1000;
const ORPHAN_MS = 48 * 3600 * 1000;
const ANALYTICS_RETAIN_MS = 180 * 24 * 3600 * 1000;

export function deleteJobFiles(id: string, userId: number) {
  return clearJobFiles(id, userId, async () => {
    for (const dir of [jobUploadDir(id), jobOutputDir(id)]) {
      await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 2 });
    }
  });
}

export function startCleanup() {
  const g = globalThis as unknown as { __tbCleanupStarted?: boolean };
  if (g.__tbCleanupStarted) return;
  g.__tbCleanupStarted = true;
  const sweep = async () => {
    try {
      await sweepOnce();
    } catch (e) {
      console.error("cleanup failed", e);
    }
  };
  setInterval(sweep, 30 * 60 * 1000).unref();
  setTimeout(sweep, 45 * 1000).unref();
}

async function sweepOnce() {
  const now = Date.now();
  await purgeSmsCodes(24 * 3600 * 1000);
  await purgeEmailCodes(24 * 3600 * 1000);
  await purgeAnalyticsEvents(now - ANALYTICS_RETAIN_MS);
  await cleanupExpiredUploads();
  for (const job of await listFinishedJobs(now - RETAIN_MS, 500)) {
    const finished = job.finishedAt ?? job.createdAt;
    if ((job.status === "done" || job.status === "failed") && now - finished > RETAIN_MS) {
      await deleteJobFiles(job.id, job.userId).catch((e) => console.error("cleanup", job.id, e));
    }
  }
  for (const root of [UPLOAD_DIR, OUTPUT_DIR]) {
    if (!fs.existsSync(root)) continue;
    for (const entry of fs.readdirSync(root)) {
      const p = path.join(root, entry);
      try {
        if (now - fs.statSync(p).mtimeMs > ORPHAN_MS) {
          fs.rmSync(p, { recursive: true, force: true });
        }
      } catch {
        // 忽略单个目录的清理失败
      }
    }
  }
}
