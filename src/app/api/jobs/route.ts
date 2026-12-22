import fs from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { clientIp, currentUser, makeSessionToken, sessionCookieOptions, USER_COOKIE } from "@/lib/auth";
import { getTool, HEIC_UNSUPPORTED_TOOLS } from "@/lib/pricing";
import { rateLimit } from "@/lib/rateLimit";
import { createAnonGuest, createJob, filterUnlockedJobIds, getJob, isJobUnlocked, getXianyuKeyword, listJobsByUser } from "@/lib/store";
import { jobUploadDir, jobOutputDir, jobLockedDir, listLockedFiles, sanitizeName } from "@/lib/files";
import { checkRequest, reusableFiles } from "@/lib/jobRules";
import { nextToolsForFile } from "@/lib/pricing";
import { enqueueJob } from "@/lib/queue";
import { missingDependencies } from "@/lib/readiness";
import { channelFromRequest, trackEvent, visitorIdFromRequest } from "@/lib/analytics";
import {
  assembleUploadSession,
  cleanupUploadChunkDir,
  getUploadSession,
  type UploadSession,
} from "@/lib/uploads";
import { quoteTool } from "@/lib/quote";

export const maxDuration = 300;

// 免费任务限频（不扣点的工具：免费工具 + 免费预览）：进程内固定窗口 24 小时，防白嫖 CPU。
// 付费任务由点数天然限流，不在此列。单实例部署前提与队列一致。
const FREE_JOB_USER_LIMIT = Math.max(1, Number(process.env.FREE_JOB_USER_LIMIT) || 20);
const FREE_JOB_IP_LIMIT = Math.max(1, Number(process.env.FREE_JOB_IP_LIMIT) || 40);
const FREE_JOB_WINDOW_MS = 24 * 3600 * 1000;

function fmtRetry(seconds: number): string {
  return seconds >= 3600 ? `${Math.ceil(seconds / 3600)} 小时` : `${Math.max(1, Math.ceil(seconds / 60))} 分钟`;
}

export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ jobs: [] });
  const url = new URL(req.url);
  const tool = url.searchParams.get("tool") ?? undefined;
  const limit = Math.trunc(Math.min(Math.max(Number(url.searchParams.get("limit")) || 10, 1), 20));
  const offset = Math.trunc(Math.min(1000000, Math.max(0, Number(url.searchParams.get("offset")) || 0)));
  const rows = await listJobsByUser(user.id, limit + 1, tool || undefined, offset, url.searchParams.get("status") || undefined);
  const jobs = rows.slice(0, limit);
  const unlockedIds = await filterUnlockedJobIds(
    jobs.filter((j) => j.status === "done" && getTool(j.tool)?.previewFree).map((j) => j.id)
  );
  return NextResponse.json({
    more: rows.length > limit,
    jobs: jobs.map((j) => {
      const def = getTool(j.tool);
      const preview = j.status === "done" && def?.previewFree;
      return {
        id: j.id,
        tool: j.tool,
        cost: j.cost,
        filename: j.files[0]?.name.replace(/^\d+_/, ""),
        status: j.status,
        error: j.error,
        outputs: j.outputs,
        createdAt: j.createdAt,
        finishedAt: j.finishedAt,
        expired: j.status === "done" && j.outputs.length === 0,
        hasFiles: j.files.length > 0 || j.outputs.length > 0,
        previewFree: def?.previewFree || undefined,
        unlockCost: def?.previewFree ? def.unlockCost : undefined,
        unlocked: preview ? unlockedIds.has(j.id) : undefined,
        lockedOutputs: preview ? listLockedFiles(j.id) : undefined,
      };
    }),
  });
}

export async function POST(req: Request) {
  let user = await currentUser();
  const visitorId = visitorIdFromRequest(req);
  const channel = channelFromRequest(req);

  const form = await req.formData();
  const toolId = String(form.get("tool") ?? "");
  const tool = getTool(toolId);
  if (!tool || !tool.enabled) return NextResponse.json({ error: "工具不存在" }, { status: 404 });
  const baseCharge = tool.previewFree ? 0 : tool.cost;
  if (!user && baseCharge > 0) return NextResponse.json({ error: "请先登录，或兑换卡密后使用" }, { status: 401 });
  let charge = baseCharge;

  let params: Record<string, string | number> = {};
  try {
    const raw = JSON.parse(String(form.get("params") ?? "{}"));
    if (raw && typeof raw === "object") params = raw;
  } catch {
    return NextResponse.json({ error: "参数格式错误" }, { status: 400 });
  }

  const rawUploadIds = form.get("uploadIds");
  let uploadIds: string[] = [];
  if (typeof rawUploadIds === "string" && rawUploadIds.trim()) {
    try {
      const parsed = JSON.parse(rawUploadIds);
      if (!Array.isArray(parsed) || parsed.some((id) => typeof id !== "string") || new Set(parsed).size !== parsed.length) {
        throw new Error();
      }
      uploadIds = parsed as string[];
    } catch {
      return NextResponse.json({ error: "分片上传参数无效，请重新提交" }, { status: 400 });
    }
  }
  const legacyFormFiles = form.getAll("files").filter((f): f is File => f instanceof File);
  if (uploadIds.length > 0 && legacyFormFiles.length > 0) {
    return NextResponse.json({ error: "不能同时使用整包上传和分片上传" }, { status: 400 });
  }
  const uploadSessions: UploadSession[] = [];
  if (uploadIds.length > 0) {
    if (!user) return NextResponse.json({ error: "上传已过期或登录状态变化，请重新选择文件" }, { status: 401 });
    if (uploadIds.length > tool.maxFiles) {
      return NextResponse.json({ error: `最多 ${tool.maxFiles} 个文件` }, { status: 400 });
    }
    for (const uploadId of uploadIds) {
      const session = await getUploadSession(uploadId);
      if (!session || session.userId !== user.id || session.tool !== tool.id ||
          session.status !== "open" || session.expiresAt <= Date.now()) {
        return NextResponse.json({ error: "有文件上传已过期或账号已变化，请重新选择文件再提交" }, { status: 409 });
      }
      uploadSessions.push(session);
    }
  }
  const files: (File | { name: string; size: number; sourcePath: string } | {
    name: string; size: number; uploadId: string;
  })[] = [
    ...legacyFormFiles,
    ...uploadSessions.map((session) => ({
      name: session.filename,
      size: session.size,
      uploadId: session.id,
    })),
  ];
  const from = form.get("fromJob");
  if (typeof from === "string" && from) {
    const job = user && await getJob(from);
    const retry = form.get("retry") === "1";
    if (!job || job.userId !== user?.id ||
        (retry ? job.status !== "failed" || job.tool !== tool.id || !job.files.length : job.status !== "done" || !job.outputs.length) ||
        Date.now() - (job.finishedAt ?? job.createdAt) >= 86400000) {
      return NextResponse.json({ error: "原任务不存在或已过期" }, { status: 404 });
    }
    const previewFree = getTool(job.tool)?.previewFree;
    const unlocked = !!previewFree && await isJobUnlocked(job.id);
    const available = retry ? job.files : reusableFiles({ outputs: job.outputs, previewFree, unlocked,
      lockedOutputs: unlocked ? listLockedFiles(job.id) : [] });
    const root = retry ? jobUploadDir(job.id) : unlocked ? jobLockedDir(job.id) : jobOutputDir(job.id);
    const names = form.getAll("sourceName");
    if (!names.length || names.length > tool.maxFiles || new Set(names).size !== names.length) {
      return NextResponse.json({ error: "接续文件数量不正确" }, { status: 400 });
    }
    for (const name of names.reverse()) {
      const source = available.find(o => o.name === name);
      if (!source || (!retry && !nextToolsForFile(source.name, job.tool).some(t => t.id === tool.id))) {
        return NextResponse.json({ error: "请选择已解锁且格式兼容的文件" }, { status: 400 });
      }
      files.unshift({ ...source, sourcePath: path.join(root, source.name) });
    }
  }
  if (files.length === 0) return NextResponse.json({ error: "请选择文件" }, { status: 400 });
  if (files.length > tool.maxFiles) {
    return NextResponse.json({ error: `最多 ${tool.maxFiles} 个文件` }, { status: 400 });
  }
  const maxBytes = tool.maxSizeMB * 1024 * 1024;
  for (const f of files) {
    if (f.size <= 0) return NextResponse.json({ error: "存在空文件" }, { status: 400 });
    if (f.size > maxBytes) {
      return NextResponse.json({ error: `单个文件不能超过 ${tool.maxSizeMB}MB` }, { status: 400 });
    }
    if (HEIC_UNSUPPORTED_TOOLS.has(tool.id) && /\.(heic|heif)$/i.test(f.name)) {
      return NextResponse.json(
        { error: "暂不支持 iPhone HEIC/HEIF 格式，请先在手机上转换为 JPG 后再上传" },
        { status: 400 }
      );
    }
  }
  // 批量工具限制单次总大小，防止大批次把内存打满
  const maxTotalBytes = (tool.maxTotalMB ?? tool.maxSizeMB) * 1024 * 1024;
  const totalBytes = files.reduce((s, f) => s + f.size, 0);
  if (totalBytes > maxTotalBytes) {
    return NextResponse.json(
      { error: `单次提交总大小不能超过 ${tool.maxTotalMB ?? tool.maxSizeMB}MB` },
      { status: 400 }
    );
  }
  const quote = quoteTool(tool, { fileCount: files.length, totalBytes, params });
  charge = quote.charge;

  const problem = checkRequest(tool, params, files.map(f => f.size));
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  const missing = missingDependencies(tool.id, tool.category);
  if (missing.length) {
    return NextResponse.json({ error: `${missing.join("、")} 未就绪，暂无法处理，未扣点` }, { status: 503 });
  }
  if (!user) {
    const created = rateLimit(`anonguest:${clientIp(req)}`, 8, FREE_JOB_WINDOW_MS);
    if (!created.ok) {
      return NextResponse.json({ error: "当前网络试用次数过多，请稍后再试或登录后继续" }, { status: 429 });
    }
    user = await createAnonGuest({ signupIp: clientIp(req) });
    (await cookies()).set(USER_COOKIE, makeSessionToken(user.id), sessionCookieOptions());
  }

  // 免费任务不扣点：账号/IP 双维限频，先于建任务和写盘执行
  if (charge === 0) {
    const userQuota = rateLimit(`freejob:u:${user.id}`, FREE_JOB_USER_LIMIT, FREE_JOB_WINDOW_MS);
    if (!userQuota.ok) {
      return NextResponse.json(
        {
          error: `今日免费额度已用完（每账号每天 ${FREE_JOB_USER_LIMIT} 次，约 ${fmtRetry(userQuota.retryAfter)}后恢复）；付费任务不受此限制`,
        },
        { status: 429 }
      );
    }
    const ipQuota = rateLimit(`freejob:ip:${clientIp(req)}`, FREE_JOB_IP_LIMIT, FREE_JOB_WINDOW_MS);
    if (!ipQuota.ok) {
      const keyword = await getXianyuKeyword();
      const tail = keyword ? `；也可回闲鱼搜索「${keyword}」拍卡密，付费任务不占用免费额度` : "";
      return NextResponse.json(
        {
          error: `当前网络今日免费额度已用完（每 IP 每天 ${FREE_JOB_IP_LIMIT} 次，约 ${fmtRetry(ipQuota.retryAfter)}后恢复）；付费任务不受此限制${tail}`,
        },
        { status: 429 }
      );
    }
  }

  async function insufficient() {
    const keyword = await getXianyuKeyword();
    const tail = keyword ? `；点数用完也可回闲鱼搜索「${keyword}」拍卡密` : "";
    return NextResponse.json(
      { error: `点数不足（本工具每次扣 ${charge} 点，请充值或兑换卡密${tail}）` },
      { status: 400 }
    );
  }

  if (user.points < charge) return insufficient();
  const id = crypto.randomUUID();
  const dir = jobUploadDir(id);
  let committed = false;
  try {
    fs.mkdirSync(dir, { recursive: true });
    const saved = [];
    for (let i = 0; i < files.length; i++) {
      const stored = `${i}_${sanitizeName(files[i]!.name)}`;
      const file = files[i]!;
      const target = path.join(dir, stored);
      if ("sourcePath" in file) await fs.promises.copyFile(file.sourcePath, target);
      else if ("uploadId" in file) {
        const session = uploadSessions.find((item) => item.id === file.uploadId);
        if (!session) throw new Error("上传会话不存在");
        await assembleUploadSession(session, target);
      }
      else await fs.promises.writeFile(target, Buffer.from(await file.arrayBuffer()));
      saved.push({ name: stored, size: files[i]!.size });
    }
    const balance = await createJob({
      id, userId: user.id, tool: tool.id, params, cost: charge, files: saved, visitorId: visitorId ?? undefined,
      uploadSessionIds: uploadIds, billing: quote,
    });
    if (balance === null) return insufficient();
    committed = true;
    await Promise.all(uploadIds.map((uploadId) => cleanupUploadChunkDir(uploadId)));
    enqueueJob(id);
    await trackEvent({
      event: "task_submitted",
      visitorId,
      userId: user.id,
      tool: tool.id,
      path: `/tools/${tool.id}`,
      channel,
      meta: {
        cost: charge,
        previewFree: !!tool.previewFree,
        uploadMode: uploadIds.length ? "chunked" : "form",
        pricingAddons: quote.additions,
      },
    });
    return NextResponse.json({ jobId: id, pointsLeft: balance });
  } catch (e) {
    if ((e as { code?: string }).code === "UPLOAD_SESSION_INVALID") {
      return NextResponse.json({ error: "文件已提交过或上传会话已失效，请核对任务中心后重试" }, { status: 409 });
    }
    console.error("submit job failed:", e);
    return NextResponse.json({ error: "提交异常，请核对最近任务后重试" }, { status: 500 });
  } finally {
    if (!committed) await fs.promises.rm(dir, { recursive: true, force: true }).catch(console.error);
  }
}
