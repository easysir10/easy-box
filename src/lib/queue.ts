import fs from "fs";
import path from "path";
import { awardFirstTaskBonus, claimNextJob, failJob, updateJob, type Job } from "./store";
import { jobOutputDir, jobUploadDir, listOutputFiles, UPLOAD_DIR } from "./files";
import { processTool } from "./processors";
import { assertJobQuality } from "./quality";
import { queueClassForTool, type QueueClass } from "./queuePolicy";
import { getTool } from "./pricing";
import { trackEvent } from "./analytics";
import { refundFreeTaskQuota } from "./freeQuota";

const MAX_CONCURRENT = Math.max(1, Math.trunc(Number(process.env.JOB_CONCURRENCY || 2)));
const HEAVY_CONCURRENT = Math.min(
  MAX_CONCURRENT,
  Math.max(1, Math.trunc(Number(process.env.HEAVY_JOB_CONCURRENCY || 1)))
);

type WorkerState = {
  started: boolean;
  draining: boolean;
  again: boolean;
  active: Map<string, QueueClass>;
  timer?: ReturnType<typeof setInterval>;
};

function workerState(): WorkerState {
  const g = globalThis as unknown as { __tbJobWorker?: WorkerState };
  if (!g.__tbJobWorker) {
    g.__tbJobWorker = {
      started: false,
      draining: false,
      again: false,
      active: new Map(),
    };
  }
  return g.__tbJobWorker;
}

/**
 * 任务状态以 MySQL 为准；这个 worker 只负责领取和占用内存并发。
 * 单实例下默认最多 2 个任务，其中重型任务最多 1 个；重启后 queued / processing 任务可续跑。
 */
export function startJobWorker() {
  const state = workerState();
  if (state.started) return;
  state.started = true;
  state.timer = setInterval(wake, 1000);
  state.timer.unref?.();
  wake();
}

export function enqueueJob(_jobId: string) {
  startJobWorker();
  wake();
}

function wake() {
  const state = workerState();
  if (state.draining) {
    state.again = true;
    return;
  }
  state.draining = true;
  void drain()
    .catch((e) => console.error("job queue drain:", e))
    .finally(() => {
      state.draining = false;
      if (state.again) {
        state.again = false;
        setImmediate(wake);
      }
    });
}

function heavyActive(state: WorkerState): number {
  let count = 0;
  for (const cls of state.active.values()) if (cls === "heavy") count++;
  return count;
}

async function drain() {
  const state = workerState();
  while (state.active.size < MAX_CONCURRENT) {
    const eligible: QueueClass[] = ["light"];
    if (heavyActive(state) < HEAVY_CONCURRENT) eligible.push("heavy");
    const job = await claimNextJob(eligible);
    if (!job) break;
    const cls = job.queueClass || queueClassForTool(job.tool);
    state.active.set(job.id, cls);
    void runClaimedJob(job)
      .catch((e) => console.error("job", job.id, e))
      .finally(() => {
        state.active.delete(job.id);
        wake();
      });
  }
}

async function runClaimedJob(job: Job) {
  const jobId = job.id;
  const outputDir = jobOutputDir(jobId);
  const def = getTool(job.tool);
  try {
    // 重排任务之前清掉上次中断的半成品，避免旧输出混进最终结果。
    fs.rmSync(outputDir, { recursive: true, force: true });
    fs.mkdirSync(outputDir, { recursive: true });
    await processTool(job.tool, {
      inputDir: jobUploadDir(jobId),
      outputDir,
      params: job.params ?? {},
      files: job.files.map((f) => ({ name: f.name, path: path.join(UPLOAD_DIR, jobId, f.name) })),
    });
    await assertJobQuality(job.tool, job.params ?? {}, outputDir, job.id);
    const outputs = listOutputFiles(outputDir);
    if (!outputs.length) throw new Error("未生成有效输出");
    await updateJob(jobId, {
      status: "done",
      outputs,
      finishedAt: Date.now(),
    });
    await trackEvent({
      event: def?.previewFree ? "preview_done" : "job_done",
      visitorId: job.visitorId,
      userId: job.userId,
      tool: job.tool,
      path: `/tools/${job.tool}`,
      meta: { cost: job.cost, previewFree: !!def?.previewFree },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (await failJob(jobId, msg)) refundFreeTaskQuota(job.userId, job.tool);
    await trackEvent({
      event: "job_failed",
      visitorId: job.visitorId,
      userId: job.userId,
      tool: job.tool,
      path: `/tools/${job.tool}`,
      meta: { cost: job.cost },
    });
    return;
  }
  if (job.cost > 0) {
    await awardFirstTaskBonus(job.userId, job.id).catch((e) => console.error("task bonus", job.id, e));
  }
}
