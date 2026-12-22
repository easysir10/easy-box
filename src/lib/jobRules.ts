import type { ToolDef } from "./pricing";

type Options = Record<string, string | number>;

/** 客户端上传前和服务端扣费前使用同一套约束。 */
export function checkRequest(tool: ToolDef, params: Options, sizes: number[]): string {
  const id = tool.id;
  if (!["idphoto", "image-matting", "image-shrink", "video-compress", "pdf-compress", "pdf-organize", "pdf-to-images"].includes(id)) return "";
  for (const p of tool.params) {
    if (p.showIf && String(params[p.showIf.key] ?? tool.params.find(x => x.key === p.showIf?.key)?.default) !== p.showIf.equals) continue;
    const raw = params[p.key] ?? p.default;
    if (p.options && !p.options.some(o => o.value === raw)) return `请选择有效的${p.label}`;
    if (p.type !== "number" && p.type !== "range") continue;
    const n = Number(raw);
    if (!String(raw).trim() || !Number.isInteger(n) || n < (p.min ?? 0) || n > (p.max ?? Infinity)) {
      return `${p.label}须为 ${p.min}～${p.max} 的整数`;
    }
  }
  if (id === "idphoto") {
    if (Number(params.targetKB) > 0 && Number(params.minKB) > Number(params.targetKB)) return "最小 KB 不能大于最大 KB";
    if (params.spec === "custom" && params.layout !== "off" &&
        (Number(params.customW) > 1680 || Number(params.customH) > 1080)) {
      return "当前规格超出六寸排版区域，请关闭排版或减小照片尺寸";
    }
  }
  if (id === "pdf-organize") {
    const pages = String(params.pages ?? "").trim();
    if (pages && !/^\d+(?:-\d+)?(?:[,，\s]+\d+(?:-\d+)?)*$/.test(pages)) {
      return "页面顺序格式无效，示例：3,1-2,5-4";
    }
  }
  if (!sizes.length) return "";
  const mb = id === "pdf-compress" ? Number(params.targetMB ?? 10)
    : id === "video-compress" && params.mode === "target" ? Number(params.targetMB ?? 20) : 0;
  if (mb && sizes.every(s => s <= mb * 1048576)) return `原文件已符合 ${mb} MB 上限，无需压缩，不占用账号额度`;
  if (id === "image-shrink" && sizes.every(s => s <= Number(params.targetKB ?? 50) * 1024)) {
    return "所选图片均已符合大小上限，无需压缩，不占用账号额度";
  }
  return "";
}

export type ResultFile = { name: string; size: number };
export function reusableFiles(job: {
  outputs: ResultFile[]; previewFree?: boolean; unlocked?: boolean; lockedOutputs?: ResultFile[];
}) {
  const files = job.previewFree ? (job.unlocked ? job.lockedOutputs ?? [] : []) : job.outputs;
  return files.filter(f => !/\.(zip|txt|srt)$/i.test(f.name) && !f.name.includes("六寸排版"));
}
