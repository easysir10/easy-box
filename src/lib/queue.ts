import fs from "fs";
import path from "path";
import { getJob, awardFirstTaskBonus, failJob, updateJob } from "./store";
import { jobOutputDir, jobUploadDir, listOutputFiles, UPLOAD_DIR } from "./files";
import { processTool } from "./processors";
import { assertJobQuality } from "./quality";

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
  const outputDir = jobOutputDir(jobId);
  try {
    await updateJob(jobId, { status: "processing" });
    fs.mkdirSync(outputDir, { recursive: true });
    await processTool(job.tool, {
      inputDir: jobUploadDir(jobId),
      outputDir,
      params: job.params ?? {},
      files: job.files.map((f) => ({ name: f.name, path: path.join(UPLOAD_DIR, jobId, f.name) })),
    });
    await assertJobQuality(job.tool, job.params ?? {}, outputDir, job.id);
    const outputs = listOutputFiles(outputDir);
    await updateJob(jobId, {
      status: "done",
      outputs,
      finishedAt: Date.now(),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await failJob(jobId, msg);
    return;
  }
  if (job.cost > 0) {
    await awardFirstTaskBonus(job.userId, job.id).catch((e) => console.error("task bonus", job.id, e));
  }
}
