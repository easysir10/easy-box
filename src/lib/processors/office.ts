import { execFile } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { pathToFileURL } from "url";
import { splitBase } from "../files";
import type { ProcessCtx } from "./index";

const SOFFICE_CANDIDATES = [
  "/usr/bin/soffice",
  "/usr/local/bin/soffice",
  "/opt/libreoffice/program/soffice",
  "C:\\Program Files\\LibreOffice\\program\\soffice.exe",
  "C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe",
];

export function resolveSoffice(): string {
  if (process.env.SOFFICE_PATH) return process.env.SOFFICE_PATH;
  for (const c of SOFFICE_CANDIDATES) {
    if (fs.existsSync(c)) return c;
  }
  return "soffice";
}

/** 上传文件以「序号_原文件名」存储，展示名剥掉序号前缀 */
function displayName(storedBase: string, ext: string): string {
  return `${storedBase.replace(/^\d+_/, "") || "document"}${ext}`;
}

/** Office 转 PDF：一次 LibreOffice 调用转全部文件（独立 profile 防并发任务锁冲突） */
export async function convertOfficeToPdf(ctx: ProcessCtx): Promise<void> {
  const soffice = resolveSoffice();
  const profile = path.join(os.tmpdir(), `eb-lo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  fs.mkdirSync(profile, { recursive: true });
  const args = [
    "--headless",
    "--norestore",
    "--nolockcheck",
    `-env:UserInstallation=${pathToFileURL(profile).href}`,
    "--convert-to",
    "pdf",
    "--outdir",
    ctx.outputDir,
    ...ctx.files.map((f) => f.path),
  ];
  try {
    await new Promise<void>((resolve, reject) => {
      execFile(
        soffice,
        args,
        { timeout: 10 * 60_000, windowsHide: true, maxBuffer: 10 * 1024 * 1024 },
        (err, stdout, stderr) => {
          if (!err) return resolve();
          if ((err as { code?: string }).code === "ENOENT") {
            reject(new Error("服务器未安装 LibreOffice，无法转换 Office 文档（Docker 镜像已内置）"));
          } else {
            reject(new Error(`转换失败：${(stderr || stdout || err.message).toString().slice(-300)}`));
          }
        }
      );
    });
  } finally {
    fs.rmSync(profile, { recursive: true, force: true });
  }

  const missing: string[] = [];
  for (const f of ctx.files) {
    const base = splitBase(f.name).base;
    const produced = path.join(ctx.outputDir, `${base}.pdf`);
    if (!fs.existsSync(produced)) {
      missing.push(displayName(base, path.extname(f.name)));
      continue;
    }
    fs.renameSync(produced, path.join(ctx.outputDir, displayName(base, ".pdf")));
  }
  if (missing.length > 0) {
    throw new Error(`转换失败：${missing.join("、")}（文件可能已加密或内容损坏）`);
  }
}
