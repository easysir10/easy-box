import fs from "fs";
import path from "path";

// pdfjs-dist 的 worker 作为静态资源复制到 public，供前端 PDF 预览使用（免打包器特殊配置）
const src = path.join(process.cwd(), "node_modules", "pdfjs-dist", "build", "pdf.worker.min.mjs");
const destDir = path.join(process.cwd(), "public");
const dest = path.join(destDir, "pdf.worker.min.mjs");
if (!fs.existsSync(src)) {
  console.error("pdf.worker.min.mjs not found — run npm install first");
  process.exit(1);
}
fs.mkdirSync(destDir, { recursive: true });
fs.copyFileSync(src, dest);
console.log("copied pdf worker -> public/pdf.worker.min.mjs");
