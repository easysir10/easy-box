import type { ToolDef } from "./pricing";

export type PriceQuote = {
  charge: number;
  unlockCost?: number;
  base: number;
  additions: { label: string; points: number }[];
  fileCount: number;
  totalBytes: number;
};

/**
 * 统一报价函数：客户端展示、上传会话预检、任务扣费和解锁扣费共用。
 * 工具没有 billing 规则时严格等于原来的 tool.cost / tool.unlockCost。
 */
export function quoteTool(
  tool: Pick<ToolDef, "cost" | "previewFree" | "unlockCost" | "billing">,
  input: { fileCount: number; totalBytes: number; params?: Record<string, string | number> }
): PriceQuote {
  const fileCount = Math.max(1, Math.trunc(Number(input.fileCount) || 1));
  const totalBytes = Math.max(0, Number(input.totalBytes) || 0);
  const additions: { label: string; points: number }[] = [];
  const rule = tool.billing;
  if (rule) {
    const included = Math.max(1, Math.trunc(rule.includedFiles ?? 1));
    const step = Math.max(1, Math.trunc(rule.fileStep ?? 1));
    const extra = Math.max(0, Math.trunc(rule.extraPerFileStep ?? 0));
    if (extra > 0 && fileCount > included) {
      const steps = Math.ceil((fileCount - included) / step);
      additions.push({ label: `超出 ${included} 个文件后每 ${step} 个加收`, points: steps * extra });
    }
    const threshold = Math.max(0, Number(rule.largeFileThresholdMB) || 0);
    const largeExtra = Math.max(0, Math.trunc(rule.largeFileExtraPoints ?? 0));
    if (threshold > 0 && largeExtra > 0 && totalBytes > threshold * 1024 * 1024) {
      additions.push({ label: `文件超过 ${threshold}MB`, points: largeExtra });
    }
  }
  const addonTotal = additions.reduce((sum, item) => sum + item.points, 0);
  const base = Math.max(0, Math.trunc(tool.cost || 0));
  const isPreview = !!tool.previewFree;
  const charge = isPreview ? 0 : base + addonTotal;
  const unlockBase = isPreview ? Math.max(0, Math.trunc(tool.unlockCost || 0)) : undefined;
  return {
    charge,
    unlockCost: unlockBase === undefined ? undefined : unlockBase + addonTotal,
    base: isPreview ? unlockBase! : base,
    additions,
    fileCount,
    totalBytes,
  };
}
