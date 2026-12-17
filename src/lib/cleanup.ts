import fs from "fs";
import path from "path";
import { listFinishedJobs, purgeEmailCodes, purgeSmsCodes, updateJob } from "./store";
import { jobOutputDir, jobUploadDir, OUTPUT_DIR, UPLOAD_DIR } from "./files";

const RETAIN_MS = 24 * 3600 * 1000;
const ORPHAN_MS = 48 * 3600 * 1000;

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
  for (const job of await listFinishedJobs(now - RETAIN_MS, 500)) {
    const finished = job.finishedAt ?? job.createdAt;
    if ((job.status === "done" || job.status === "failed") && now - finished > RETAIN_MS) {
      fs.rmSync(jobUploadDir(job.id), { recursive: true, force: true });
      fs.rmSync(jobOutputDir(job.id), { recursive: true, force: true });
      if (job.outputs.length > 0) {
        await updateJob(job.id, { outputs: [] });
      }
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
