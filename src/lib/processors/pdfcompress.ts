import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import { PDFDocument } from "pdf-lib";
import { splitBase } from "../files";
import type { ProcessCtx } from "./index";

export function resolveGhostscript(): string | null {
  const windows = process.platform === "win32";
  const dirs = (process.env.PATH ?? "").split(path.delimiter).filter(Boolean);
  if (windows) {
    for (const root of [process.env.ProgramFiles, process.env["ProgramFiles(x86)"]]) {
      if (!root) continue;
      const gs = path.join(root, "gs");
      try {
        for (const version of fs.readdirSync(gs).sort().reverse()) dirs.push(path.join(gs, version, "bin"));
      } catch { /* 非标准安装可指定 GS_PATH */ }
    }
  } else dirs.push("/usr/bin", "/usr/local/bin");
  const names = process.env.GS_PATH ? [process.env.GS_PATH] : windows ? ["gswin64c", "gswin32c", "gs"] : ["gs"];
  for (const name of names) {
    const bin = windows && !path.extname(name) ? `${name}.exe` : name;
    for (const dir of path.basename(bin) === bin ? dirs : [""]) {
      const file = path.resolve(dir, bin);
      try {
        fs.accessSync(file, fs.constants.X_OK);
        if (fs.statSync(file).isFile()) return file;
      } catch { /* 检查下一个候选程序 */ }
    }
  }
  return null;
}

export function runGhostscript(
  bin: string,
  args: string[],
  options: { timeoutMs?: number; label?: string } = {}
): Promise<void> {
  const timeoutMs = options.timeoutMs ?? 180000;
  const label = options.label ?? "PDF 处理";
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
    const timer = setTimeout(() => {
      p.kill("SIGKILL");
      reject(new Error(`${label}超时，请拆分文件或降低图片清晰度后重试`));
    }, timeoutMs);
    let err = "";
    p.stderr.on("data", (d: Buffer) => {
      err = (err + d.toString()).slice(-1000);
    });
    p.on("error", (e) => {
      clearTimeout(timer);
      reject(new Error(`${label}组件启动失败：${e.message}`));
    });
    p.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`${label}失败：${err.slice(-300) || `退出码 ${code}`}`));
    });
  });
}

export async function compressPdf(ctx: ProcessCtx): Promise<void> {
  const f = ctx.files[0]!;
  const targetMB = Math.min(100, Math.max(1, Number(ctx.params.targetMB) || 10));
  const targetBytes = targetMB * 1024 * 1024;
  const gs = resolveGhostscript();
  if (!gs) throw new Error("PDF 压缩组件未就绪");
  const { base } = splitBase(f.name);
  const out = path.join(ctx.outputDir, `${base.slice(0, 70).replaceAll("%", "_")}_${targetMB}MB.pdf`);
  const original = await fs.promises.readFile(f.path);
  if (!original.subarray(0, 1024).includes("%PDF-")) throw new Error("请上传有效 PDF 文件");
  const pages = (await PDFDocument.load(original)).getPageCount();
  if (!pages) throw new Error("PDF 无有效页面");
  const presets = ["/ebook", "/screen"];
  let lastSize = Infinity;
  for (const preset of presets) {
    await runGhostscript(gs, [
      "-dSAFER",
      "-dPDFSTOPONERROR",
      "-sDEVICE=pdfwrite",
      "-dCompatibilityLevel=1.4",
      `-dPDFSETTINGS=${preset}`,
      "-dNOPAUSE",
      "-dQUIET",
      "-dBATCH",
      `-sOutputFile=${out}`,
      f.path,
    ], { timeoutMs: 180000, label: "PDF 压缩" });
    lastSize = fs.existsSync(out) ? fs.statSync(out).size : 0;
    if (lastSize > 0 && lastSize <= targetBytes && lastSize < original.length) {
      const result = await PDFDocument.load(await fs.promises.readFile(out));
      if (result.getPageCount() !== pages) throw new Error("PDF 压缩后页数发生变化");
      return;
    }
  }
  if (lastSize <= 0) throw new Error("PDF 压缩结果为空");
  throw new Error(`无法压到 ${targetMB}MB 以内（当前约 ${(lastSize / 1024 / 1024).toFixed(1)}MB），请提高目标大小`);
}
