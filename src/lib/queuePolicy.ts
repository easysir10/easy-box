export type QueueClass = "light" | "heavy";

/**
 * 2 核 2G 实例上，把会启动 FFmpeg / LibreOffice / Ghostscript / 本地模型的工具
 * 单独放进重型队列，默认只允许 1 个重型任务并发，避免把内存和 CPU 打满。
 */
export const HEAVY_TOOL_IDS = new Set([
  "video-compress",
  "video-convert",
  "video-cut",
  "gif-maker",
  "video-subtitle",
  "office2pdf",
  "pdf-compress",
  "pdf-to-images",
  "pdf2word",
  "idphoto",
  "image-matting",
  "ocr",
]);

export function queueClassForTool(toolId: string): QueueClass {
  return HEAVY_TOOL_IDS.has(toolId) ? "heavy" : "light";
}
