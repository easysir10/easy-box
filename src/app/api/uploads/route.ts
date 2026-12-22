import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { clientIp, currentUser, makeSessionToken, sessionCookieOptions, USER_COOKIE } from "@/lib/auth";
import { FREE_SITE_MODE, getTool, HEIC_UNSUPPORTED_TOOLS } from "@/lib/pricing";
import { rateLimit } from "@/lib/rateLimit";
import { createAnonGuest } from "@/lib/store";
import { missingDependencies } from "@/lib/readiness";
import { sanitizeName } from "@/lib/files";
import {
  UPLOAD_CHUNK_SIZE,
  createUploadSession,
  totalChunks,
} from "@/lib/uploads";
import { quoteTool } from "@/lib/quote";
import { freeQuotaLimits } from "@/lib/freeQuota";

export const dynamic = "force-dynamic";

const HOUR = 3600 * 1000;
const FREE_JOB_WINDOW_MS = 24 * HOUR;

export async function POST(req: Request) {
  const limitedIp = rateLimit(`upload-session:ip:${clientIp(req)}`, 300, HOUR);
  if (!limitedIp.ok) {
    return NextResponse.json({ error: "上传会话创建过于频繁，请稍后再试" }, { status: 429 });
  }
  const body = await req.json().catch(() => null) as {
    tool?: unknown;
    filename?: unknown;
    size?: unknown;
    fileCount?: unknown;
    totalBytes?: unknown;
  } | null;
  if (!body) return NextResponse.json({ error: "请求格式错误" }, { status: 400 });

  const toolId = typeof body.tool === "string" ? body.tool : "";
  const tool = getTool(toolId);
  if (!tool?.enabled) return NextResponse.json({ error: "工具不存在" }, { status: 404 });
  const rawFilename = typeof body.filename === "string" ? body.filename.trim() : "";
  if (!rawFilename) return NextResponse.json({ error: "文件名不能为空" }, { status: 400 });
  const filename = sanitizeName(rawFilename);
  const size = Number(body.size);
  const fileCount = Number(body.fileCount ?? 1);
  const totalBytes = Number(body.totalBytes ?? size);
  if (!Number.isSafeInteger(size) || size <= 0) {
    return NextResponse.json({ error: "文件信息无效" }, { status: 400 });
  }
  if (size > tool.maxSizeMB * 1024 * 1024) {
    return NextResponse.json({ error: `单个文件不能超过 ${tool.maxSizeMB}MB` }, { status: 400 });
  }
  if (!Number.isInteger(fileCount) || fileCount < 1 || fileCount > tool.maxFiles) {
    return NextResponse.json({ error: `文件数量不能超过 ${tool.maxFiles} 个` }, { status: 400 });
  }
  if (!Number.isSafeInteger(totalBytes) || totalBytes < size ||
      totalBytes > (tool.maxTotalMB ?? tool.maxSizeMB) * 1024 * 1024) {
    return NextResponse.json(
      { error: `单次提交总大小不能超过 ${tool.maxTotalMB ?? tool.maxSizeMB}MB` },
      { status: 400 }
    );
  }
  if (HEIC_UNSUPPORTED_TOOLS.has(tool.id) && /\.(heic|heif)$/i.test(filename)) {
    return NextResponse.json(
      { error: "暂不支持 iPhone HEIC/HEIF 格式，请先在手机上转换为 JPG 后再上传，文件尚未上传" },
      { status: 400 }
    );
  }

  const { charge: listCharge } = quoteTool(tool, { fileCount, totalBytes });
  const charge = FREE_SITE_MODE ? 0 : listCharge;
  let user = await currentUser();
  if (!user && charge > 0) {
    return NextResponse.json({ error: "请先登录后使用，文件尚未上传" }, { status: 401 });
  }
  const missing = missingDependencies(tool.id, tool.category);
  if (missing.length) {
    return NextResponse.json({ error: `${missing.join("、")} 未就绪，暂无法处理，文件尚未上传` }, { status: 503 });
  }
  if (!user) {
    const created = rateLimit(`anonguest:v2:${clientIp(req)}`, freeQuotaLimits().anonymousIp, FREE_JOB_WINDOW_MS);
    if (!created.ok) {
      return NextResponse.json({ error: "当前网络试用次数过多，请稍后再试或登录后继续" }, { status: 429 });
    }
    user = await createAnonGuest({ signupIp: clientIp(req) });
    (await cookies()).set(USER_COOKIE, makeSessionToken(user.id), sessionCookieOptions());
  }
  const limitedUser = rateLimit(`upload-session:u:${user.id}`, 250, HOUR);
  if (!limitedUser.ok) {
    return NextResponse.json({ error: "当前账号上传会话创建过多，请稍后再试" }, { status: 429 });
  }
  if (charge > 0 && user.points < charge) {
    return NextResponse.json({ error: "当前账号额度不足，文件尚未上传" }, { status: 400 });
  }

  const session = await createUploadSession({
    userId: user.id,
    tool: tool.id,
    filename,
    size,
  });
  return NextResponse.json({
    id: session.id,
    chunkSize: UPLOAD_CHUNK_SIZE,
    totalChunks: totalChunks(session),
    size: session.size,
    expiresAt: session.expiresAt,
  });
}
