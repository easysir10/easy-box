import fs from "fs";
import path from "path";
import { getJob, awardFirstTaskBonus, spendPoints, updateJob } from "./store";
import { jobOutputDir, jobUploadDir, listOutputFiles, UPLOAD_DIR } from "./files";
import { processTool } from "./processors";

const MAX_CONCURRENT = Math.max(1, Number(process.env.JOB_CONCURRENCY || 2));
const pending: string[] = [];
let active = 0;

export function enqueueJob(jobId: string) {
  pending.push(jobId);
  setImmediate(pump);
}

function pump() {
  while (active < MAX_CONCURRENT && pending.length > 0) {
    const id = pending.shift()!;
    active++;
    runJob(id)
      .catch((e) => console.error("job", id, e))
      .finally(() => {
        active--;
        pump();
      });
  }
}

async function runJob(jobId: string) {
  const job = await getJob(jobId);
  if (!job || job.status !== "queued") return;
  await updateJob(jobId, { status: "processing" });
  const outputDir = jobOutputDir(jobId);
  fs.mkdirSync(outputDir, { recursive: true });
  try {
    await processTool(job.tool, {
      inputDir: jobUploadDir(jobId),
      outputDir,
      params: job.params ?? {},
      files: job.files.map((f) => ({ name: f.name, path: path.join(UPLOAD_DIR, jobId, f.name) })),
    });
    await updateJob(jobId, {
      status: "done",
      outputs: listOutputFiles(outputDir),
      finishedAt: Date.now(),
    });
    // 首次任务成功奖励（幂等，每用户只发一次）；ref 记为任务 id，状态接口可回查
    await awardFirstTaskBonus(job.userId, job.id);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await updateJob(jobId, { status: "failed", error: msg, finishedAt: Date.now() });
    // 失败自动退点（免费工具/免费预览没有扣点，无需退）
    if (job.cost > 0) await spendPoints(job.userId, job.cost, "refund", job.id);
  }
}
