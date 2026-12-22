export type ParamDef = {
  key: string;
  label: string;
  type: "select" | "number" | "text" | "range";
  options?: { value: string; label: string }[];
  min?: number;
  max?: number;
  step?: number;
  default: string | number;
  placeholder?: string;
  required?: boolean;
  help?: string;
  showIf?: { key: string; equals: string };
};

export type ToolCategory = "media" | "pdf" | "image" | "other";

export const TOOL_CATEGORIES: { id: "all" | ToolCategory; label: string }[] = [
  { id: "all", label: "全部" },
  { id: "media", label: "音视频" },
  { id: "pdf", label: "PDF 文档" },
  { id: "image", label: "图片处理" },
  { id: "other", label: "效率工具" },
];

export type ToolAccess = "free" | "preview" | "paid";

/**
 * 社区免费版开关。开启后所有工具均可免费使用，提交和解锁不扣点数；
 * 防滥用由服务端按账号/IP 的免费额度负责。保留点数目录仅用于内部成本计量。
 */
export const FREE_SITE_MODE = true;

export type ToolDef = {
  id: string;
  name: string;
  emoji: string;
  category: ToolCategory;
  tagline: string;
  desc: string;
  cost: number;
  accept: string;
  multiple: boolean;
  maxFiles: number;
  maxSizeMB: number;
  /** 批量工具单次提交总大小上限 MB（缺省 = maxSizeMB，即单文件工具行为不变） */
  maxTotalMB?: number;
  params: ParamDef[];
  enabled: boolean;
  phase: 1 | 2 | 3;
  /** 免费预览模式：提交不扣点，仅产出带水印/截断的预览文件；下载高清原件需扣 unlockCost 点 */
  previewFree?: boolean;
  /** 解锁高清输出的扣点数（previewFree = true 时生效） */
  unlockCost?: number;
  /**
   * 可选阶梯计费规则。当前所有工具保持固定价；后续可在不改报价引擎的情况下启用
   * 按数量/大文件加价，并由前端和后端共用同一份报价。
   */
  billing?: {
    includedFiles?: number;
    fileStep?: number;
    extraPerFileStep?: number;
    largeFileThresholdMB?: number;
    largeFileExtraPoints?: number;
  };
};

export function getToolAccess(tool: Pick<ToolDef, "cost" | "previewFree">): ToolAccess {
  if (FREE_SITE_MODE) return "free";
  if (tool.previewFree) return "preview";
  if (tool.cost === 0) return "free";
  return "paid";
}

export const TOOLS: ToolDef[] = [
  {
    id: "video-compress",
    name: "视频压缩",
    emoji: "🎬",
    category: "media",
    tagline: "可按画质压缩，也可压到指定大小",
    desc: "输出 MP4(H.264+AAC)，可按压缩强度处理，也可指定目标大小（如 20MB）",
    cost: 2,
    accept: "video/*",
    multiple: false,
    maxFiles: 1,
    maxSizeMB: 300,
    params: [
      {
        key: "mode",
        label: "压缩方式",
        type: "select",
        default: "level",
        options: [
          { value: "level", label: "按画质强度" },
          { value: "target", label: "压到指定大小" },
        ],
      },
      {
        key: "level",
        label: "压缩强度",
        type: "select",
        default: "balanced",
        showIf: { key: "mode", equals: "level" },
        options: [
          { value: "high", label: "高清优先（体积略大）" },
          { value: "balanced", label: "均衡（推荐）" },
          { value: "extreme", label: "极限压缩（画质有损）" },
        ],
      },
      {
        key: "targetMB",
        label: "目标大小（MB）",
        type: "number",
        default: 20,
        min: 5,
        max: 200,
        step: 1,
        required: true,
        showIf: { key: "mode", equals: "target" },
        help: "如微信发送可先试 20 或 25；无法达到时会提示提高目标或缩短视频",
      },
    ],
    enabled: true,
    phase: 1,
  },
  {
    id: "audio-extract",
    name: "视频提取音频",
    emoji: "🎵",
    category: "media",
    tagline: "视频转 MP3 / M4A",
    desc: "从视频或音频文件中提取音轨，输出 MP3（通用）或 M4A（更小）",
    cost: 1,
    accept: "video/*,audio/*",
    multiple: false,
    maxFiles: 1,
    maxSizeMB: 300,
    params: [
      {
        key: "format",
        label: "输出格式",
        type: "select",
        default: "mp3",
        options: [
          { value: "mp3", label: "MP3（通用兼容）" },
          { value: "m4a", label: "M4A（体积更小）" },
        ],
      },
    ],
    enabled: true,
    phase: 1,
  },
  {
    id: "audio-cut",
    name: "音频剪辑",
    emoji: "✂️",
    category: "media",
    tagline: "截取片段 / 铃声制作",
    desc: "按起止秒数裁剪音频，输出 MP3。可用于做手机铃声、截取素材",
    cost: 1,
    accept: "audio/*",
    multiple: false,
    maxFiles: 1,
    maxSizeMB: 100,
    params: [
      { key: "start", label: "开始（秒）", type: "number", default: 0, min: 0, step: 1, required: true },
      { key: "end", label: "结束（秒）", type: "number", default: "", placeholder: "如 30", required: true, help: "从第几秒到第几秒" },
    ],
    enabled: true,
    phase: 1,
  },
  {
    id: "video-convert",
    name: "视频格式转换",
    emoji: "🔄",
    category: "media",
    tagline: "mov/mkv/avi 一键转 MP4",
    desc: "任何常见视频转成兼容性最好的 MP4（H.264+AAC），微信 / QQ / 手机都能直接播放",
    cost: 2,
    accept: "video/*,.mkv,.avi,.flv,.webm,.mov,.wmv,.ts,.m4v,.3gp",
    multiple: false,
    maxFiles: 1,
    maxSizeMB: 300,
    params: [],
    enabled: true,
    phase: 1,
  },
  {
    id: "video-cut",
    name: "视频片段截取",
    emoji: "⏱️",
    category: "media",
    tagline: "截取视频中的一段",
    desc: "按起止秒数裁剪视频片段，重编码输出 MP4，精确到秒",
    cost: 2,
    accept: "video/*,.mkv,.avi,.flv,.webm,.mov,.wmv,.ts,.m4v,.3gp",
    multiple: false,
    maxFiles: 1,
    maxSizeMB: 300,
    params: [
      { key: "start", label: "开始（秒）", type: "number", default: 0, min: 0, step: 1, required: true },
      { key: "end", label: "结束（秒）", type: "number", default: "", placeholder: "如 30", required: true, help: "从第几秒到第几秒" },
    ],
    enabled: true,
    phase: 1,
  },
  {
    id: "gif-maker",
    name: "GIF 制作",
    emoji: "🎞️",
    category: "media",
    tagline: "视频 / 图片转 GIF 动图",
    desc: "视频片段转 GIF，或按顺序把多张图片合成 GIF，可调帧率与宽度",
    cost: 2,
    accept: "video/*,image/*",
    multiple: true,
    maxFiles: 60,
    maxSizeMB: 100,
    maxTotalMB: 100,
    params: [
      { key: "fps", label: "帧率", type: "number", default: 12, min: 5, max: 24, step: 1, help: "每秒帧数，越高越流畅" },
      { key: "width", label: "宽度（px）", type: "number", default: 480, min: 100, max: 1080, step: 20, help: "高度等比缩放" },
      { key: "start", label: "开始（秒）", type: "number", default: "", min: 0, step: 0.1, placeholder: "整段", help: "视频转 GIF 时可只取一段，留空 = 从头" },
      { key: "end", label: "结束（秒）", type: "number", default: "", min: 0, step: 0.1, placeholder: "整段", help: "留空 = 到结尾" },
    ],
    enabled: true,
    phase: 1,
  },
  {
    id: "audio-convert",
    name: "音频格式转换",
    emoji: "🎧",
    category: "media",
    tagline: "flac/wav/ogg 转 MP3",
    desc: "无损或特殊音频转成 MP3 / M4A / WAV，兼容车机与移动设备",
    cost: 1,
    accept: "audio/*,.flac,.wav,.ogg,.aac,.wma,.aiff,.m4a,.opus",
    multiple: false,
    maxFiles: 1,
    maxSizeMB: 200,
    params: [
      {
        key: "format",
        label: "输出格式",
        type: "select",
        default: "mp3",
        options: [
          { value: "mp3", label: "MP3（通用兼容）" },
          { value: "m4a", label: "M4A（体积更小）" },
          { value: "wav", label: "WAV（无损）" },
        ],
      },
    ],
    enabled: true,
    phase: 1,
  },
  {
    id: "pdf-merge",
    name: "PDF 合并",
    emoji: "📎",
    category: "pdf",
    tagline: "多个 PDF 合成一个",
    desc: "按上传顺序合并为单个 PDF，最多 20 个文件",
    cost: 1,
    accept: "application/pdf,.pdf",
    multiple: true,
    maxFiles: 20,
    maxSizeMB: 100,
    maxTotalMB: 300,
    params: [],
    enabled: true,
    phase: 1,
  },
  {
    id: "pdf-split",
    name: "PDF 拆分 / 提取页",
    emoji: "📄",
    category: "pdf",
    tagline: "逐页拆分或抽取部分页",
    desc: "拆成单页 ZIP 包，或按页码范围（如 1-3,5,8-10）提取为新 PDF",
    cost: 1,
    accept: "application/pdf,.pdf",
    multiple: false,
    maxFiles: 1,
    maxSizeMB: 100,
    params: [
      {
        key: "mode",
        label: "拆分方式",
        type: "select",
        default: "each",
        options: [
          { value: "each", label: "每页拆成一个 PDF（打包 ZIP）" },
          { value: "range", label: "提取指定页（合成一个 PDF）" },
        ],
      },
      {
        key: "ranges",
        label: "页码范围",
        type: "text",
        default: "",
        placeholder: "如 1-3,5,8-10",
        showIf: { key: "mode", equals: "range" },
        help: "从 1 开始计数",
      },
    ],
    enabled: true,
    phase: 1,
  },
  {
    id: "img2pdf",
    name: "图片转 PDF",
    emoji: "🖼️",
    category: "pdf",
    tagline: "扫描件 / 图片合成 PDF",
    desc: "多张图片按顺序合成一个 PDF，支持按图片尺寸或 A4 排版",
    cost: 1,
    accept: "image/*",
    multiple: true,
    maxFiles: 50,
    maxSizeMB: 20,
    maxTotalMB: 150,
    params: [
      {
        key: "page",
        label: "页面尺寸",
        type: "select",
        default: "auto",
        options: [
          { value: "auto", label: "按图片尺寸（推荐扫描件）" },
          { value: "a4", label: "统一 A4 排版" },
        ],
      },
    ],
    enabled: true,
    phase: 1,
  },
  {
    id: "pdf-stamp",
    name: "PDF 加页码 / 水印",
    emoji: "🔢",
    category: "pdf",
    tagline: "页码、平铺水印",
    desc: "给 PDF 每页加「第 X 页 / 共 Y 页」页码，或平铺 / 居中文字水印（支持中文）",
    cost: 1,
    accept: "application/pdf,.pdf",
    multiple: false,
    maxFiles: 1,
    maxSizeMB: 100,
    params: [
      {
        key: "mode",
        label: "类型",
        type: "select",
        default: "pagenum",
        options: [
          { value: "pagenum", label: "页码（第 X 页 / 共 Y 页）" },
          { value: "watermark", label: "文字水印" },
        ],
      },
      { key: "text", label: "水印文字", type: "text", default: "", placeholder: "如 内部资料", required: true, showIf: { key: "mode", equals: "watermark" } },
      {
        key: "position",
        label: "水印位置",
        type: "select",
        default: "tile",
        options: [
          { value: "tile", label: "平铺全页（防转发）" },
          { value: "center", label: "居中大字" },
          { value: "bottom-right", label: "右下角" },
        ],
        showIf: { key: "mode", equals: "watermark" },
      },
      { key: "fontSize", label: "字号 px", type: "number", default: 36, min: 12, max: 120, step: 2 },
      { key: "opacity", label: "不透明度 %", type: "range", default: 30, min: 10, max: 100, step: 5, showIf: { key: "mode", equals: "watermark" } },
    ],
    enabled: true,
    phase: 1,
  },
  {
    id: "pdf-organize",
    name: "PDF 页面整理",
    emoji: "🗂️",
    category: "pdf",
    tagline: "排序 / 删除 / 旋转页面",
    desc: "按页码顺序重排、只提取需要的页面或删除其他页，并可整体旋转 90/180/270 度。原文件不会被修改",
    cost: 1,
    accept: "application/pdf,.pdf",
    multiple: false,
    maxFiles: 1,
    maxSizeMB: 100,
    params: [
      {
        key: "pages",
        label: "保留页面与顺序",
        type: "text",
        default: "",
        placeholder: "留空 = 全部；例：3,1-2,5-4",
        help: "用逗号分隔；未填写的页会被删除。5-4 表示倒序保留 5、4 页。",
      },
      {
        key: "rotate",
        label: "整体旋转",
        type: "select",
        default: "0",
        options: [
          { value: "0", label: "不旋转" },
          { value: "90", label: "顺时针 90°" },
          { value: "180", label: "旋转 180°" },
          { value: "270", label: "逆时针 90°" },
        ],
      },
    ],
    enabled: true,
    phase: 3,
  },
  {
    id: "pdf-to-images",
    name: "PDF 转图片",
    emoji: "🖼️",
    category: "pdf",
    tagline: "每页输出 PNG / JPG",
    desc: "将 PDF 逐页转成清晰图片，支持 PNG/JPG 与 96/150/200 DPI。单次最多 30 页，多页分别下载，方便手机查看和接续处理",
    cost: 2,
    accept: "application/pdf,.pdf",
    multiple: false,
    maxFiles: 1,
    maxSizeMB: 100,
    params: [
      {
        key: "format",
        label: "图片格式",
        type: "select",
        default: "png",
        options: [
          { value: "png", label: "PNG（文字更清晰）" },
          { value: "jpg", label: "JPG（体积更小）" },
        ],
      },
      {
        key: "dpi",
        label: "清晰度",
        type: "select",
        default: "150",
        options: [
          { value: "96", label: "96 DPI（快速预览）" },
          { value: "150", label: "150 DPI（推荐）" },
          { value: "200", label: "200 DPI（更清晰，耗时更长）" },
        ],
      },
    ],
    enabled: true,
    phase: 3,
  },
  {
    id: "image-compress",
    name: "图片批量压缩",
    emoji: "🗜️",
    category: "image",
    tagline: "一次压一批，省空间不糊图",
    desc: "批量压缩/缩放图片，可选输出 JPG / WebP / PNG，打包 ZIP 下载",
    cost: 2,
    accept: "image/*",
    multiple: true,
    maxFiles: 50,
    maxSizeMB: 20,
    maxTotalMB: 150,
    params: [
      { key: "quality", label: "画质", type: "range", default: 78, min: 50, max: 95, step: 1 },
      { key: "maxWidth", label: "最长边缩到（px）", type: "number", default: "", placeholder: "留空 = 保持原尺寸", help: "如 1920" },
      {
        key: "format",
        label: "输出格式",
        type: "select",
        default: "jpg",
        options: [
          { value: "jpg", label: "JPG（通用）" },
          { value: "webp", label: "WebP（更小）" },
          { value: "png", label: "PNG（无损）" },
        ],
      },
    ],
    enabled: true,
    phase: 1,
  },
  {
    id: "image-watermark",
    name: "图片批量加水印",
    emoji: "💧",
    category: "image",
    tagline: "防盗图，平铺水印最有效",
    desc: "批量添加文字水印，支持平铺 / 九宫格位置 / 透明度，打包 ZIP 下载",
    cost: 0,
    accept: "image/*",
    multiple: true,
    maxFiles: 50,
    maxSizeMB: 20,
    maxTotalMB: 150,
    params: [
      { key: "text", label: "水印文字", type: "text", default: "", placeholder: "如 @你的店铺名", required: true },
      {
        key: "position",
        label: "位置",
        type: "select",
        default: "tile",
        options: [
          { value: "tile", label: "平铺全图（防盗图推荐）" },
          { value: "center", label: "居中" },
          { value: "bottom-right", label: "右下角" },
          { value: "bottom-center", label: "底部居中" },
          { value: "top-left", label: "左上角" },
        ],
      },
      { key: "opacity", label: "不透明度 %", type: "range", default: 40, min: 10, max: 100, step: 5 },
      { key: "fontSize", label: "字号 px", type: "number", default: 36, min: 12, max: 200, step: 2 },
      {
        key: "color",
        label: "颜色",
        type: "select",
        default: "white",
        options: [
          { value: "white", label: "白色" },
          { value: "black", label: "黑色" },
          { value: "red", label: "红色" },
        ],
      },
    ],
    enabled: true,
    phase: 1,
  },
  {
    id: "image-rename",
    name: "图片批量改名",
    emoji: "📦",
    category: "image",
    tagline: "前缀+序号，打包 ZIP",
    desc: "按「前缀+序号」规则批量重命名图片并打包下载",
    cost: 0,
    accept: "image/*",
    multiple: true,
    maxFiles: 200,
    maxSizeMB: 20,
    maxTotalMB: 300,
    params: [
      { key: "prefix", label: "文件名前缀", type: "text", default: "photo", required: true },
      { key: "startNumber", label: "起始序号", type: "number", default: 1, min: 0, step: 1 },
      {
        key: "digits",
        label: "序号位数",
        type: "select",
        default: "2",
        options: [
          { value: "1", label: "1 位（1,2,3…）" },
          { value: "2", label: "2 位（01,02…）" },
          { value: "3", label: "3 位（001,002…）" },
        ],
      },
    ],
    enabled: true,
    phase: 1,
  },
  {
    id: "image-convert",
    name: "图片格式转换",
    emoji: "🎨",
    category: "image",
    tagline: "HEIC/WebP/AVIF 转 JPG",
    desc: "批量把 iPhone HEIC、WebP、AVIF、TIFF 等转成通用 JPG / PNG / WebP，打包 ZIP 下载",
    cost: 1,
    accept: "image/*,.heic,.heif",
    multiple: true,
    maxFiles: 100,
    maxSizeMB: 50,
    maxTotalMB: 200,
    params: [
      {
        key: "format",
        label: "输出格式",
        type: "select",
        default: "jpg",
        options: [
          { value: "jpg", label: "JPG（通用）" },
          { value: "png", label: "PNG（无损）" },
          { value: "webp", label: "WebP（更小）" },
        ],
      },
    ],
    enabled: true,
    phase: 1,
  },
  {
    id: "image-shrink",
    name: "图片压到指定大小",
    emoji: "🎯",
    category: "image",
    tagline: "报名照压到 20K / 50K",
    desc: "把图片精确压缩到指定 KB 以内（考试报名、系统上传硬性限制），自动在尺寸与画质间取舍",
    cost: 2,
    accept: "image/*",
    multiple: true,
    maxFiles: 20,
    maxSizeMB: 30,
    maxTotalMB: 100,
    params: [
      { key: "targetKB", label: "目标大小（KB）", type: "number", default: 50, min: 5, max: 2000, step: 5, required: true, help: "如报名系统要求不超过 50KB 就填 50" },
      {
        key: "keepPixels",
        label: "保持像素尺寸",
        type: "select",
        default: "off",
        options: [
          { value: "off", label: "必要时缩小尺寸" },
          { value: "on", label: "保持宽高，只降画质" },
        ],
        help: "报名系统若同时限制像素和 KB，请选保持宽高",
      },
    ],
    enabled: true,
    phase: 1,
  },
  {
    id: "image-resize",
    name: "图片批量改尺寸",
    emoji: "📐",
    category: "image",
    tagline: "改到精确宽高",
    desc: "批量调整到指定宽高：填满裁切 / 完整留白 / 只按一边等比缩放，打包 ZIP 下载",
    cost: 1,
    accept: "image/*",
    multiple: true,
    maxFiles: 100,
    maxSizeMB: 20,
    maxTotalMB: 150,
    params: [
      { key: "width", label: "宽度（px）", type: "number", default: "", placeholder: "如 800" },
      { key: "height", label: "高度（px）", type: "number", default: "", placeholder: "如 800" },
      {
        key: "fit",
        label: "尺寸模式",
        type: "select",
        default: "cover",
        options: [
          { value: "cover", label: "填满裁切（宽高都填时）" },
          { value: "contain", label: "完整留白（白底补齐）" },
        ],
        help: "只填一边时自动等比缩放",
      },
      {
        key: "format",
        label: "输出格式",
        type: "select",
        default: "jpg",
        options: [
          { value: "jpg", label: "JPG（通用）" },
          { value: "png", label: "PNG（无损）" },
          { value: "webp", label: "WebP（更小）" },
        ],
      },
    ],
    enabled: true,
    phase: 1,
  },
  {
    id: "image-merge",
    name: "图片拼接",
    emoji: "🧩",
    category: "image",
    tagline: "多张合成一张长图",
    desc: "按顺序把多张图片拼成横向 / 纵向长图，适合聊天记录、商品图拼接",
    cost: 0,
    accept: "image/*",
    multiple: true,
    maxFiles: 30,
    maxSizeMB: 20,
    maxTotalMB: 150,
    params: [
      {
        key: "direction",
        label: "拼接方向",
        type: "select",
        default: "vertical",
        options: [
          { value: "vertical", label: "纵向（上下拼成长图）" },
          { value: "horizontal", label: "横向（左右拼接）" },
        ],
      },
      { key: "gap", label: "图片间距（px）", type: "number", default: 0, min: 0, max: 50, step: 2 },
    ],
    enabled: true,
    phase: 1,
  },
  {
    id: "image-split",
    name: "长图切割",
    emoji: "🔲",
    category: "image",
    tagline: "长图切条 / 九宫格",
    desc: "把长图切成多条（发微博 / 朋友圈分段），或居中裁成九宫格，打包 ZIP 下载",
    cost: 0,
    accept: "image/*",
    multiple: false,
    maxFiles: 1,
    maxSizeMB: 50,
    params: [
      {
        key: "mode",
        label: "切割方式",
        type: "select",
        default: "count",
        options: [
          { value: "count", label: "切成 N 段" },
          { value: "height", label: "按每段高度切" },
          { value: "grid", label: "居中裁成九宫格" },
        ],
      },
      { key: "count", label: "段数", type: "number", default: 3, min: 2, max: 20, step: 1, showIf: { key: "mode", equals: "count" } },
      { key: "sliceHeight", label: "每段高度（px）", type: "number", default: 1200, min: 100, max: 5000, step: 50, showIf: { key: "mode", equals: "height" } },
    ],
    enabled: true,
    phase: 1,
  },

  // ---- 二期 / 三期占位（后台可随时启用新模块）----
  {
    id: "pdf-compress",
    name: "PDF 压缩",
    emoji: "🗜️",
    category: "pdf",
    tagline: "压到指定大小，方便上传",
    desc: "降低 PDF 中的图片分辨率以满足上传限制，保留页数。请保留原件，含签名、表单的文档不建议转换。",
    cost: 2,
    accept: "application/pdf,.pdf",
    multiple: false,
    maxFiles: 1,
    maxSizeMB: 100,
    params: [
      { key: "targetMB", label: "目标大小（MB）", type: "number", default: 10, min: 1, max: 100, step: 1, required: true },
    ],
    enabled: true,
    phase: 3,
  },
  {
    id: "pdf2word",
    name: "PDF 转 Word",
    emoji: "📝",
    category: "pdf",
    tagline: "文字层提取，可编辑文档",
    desc: "提取 PDF 文字层，按页序生成可编辑的 Word 文档（保留段落文字，不含复杂排版；扫描件请改用「图片文字识别」）",
    cost: 3,
    accept: "application/pdf,.pdf",
    multiple: false,
    maxFiles: 1,
    maxSizeMB: 100,
    params: [],
    enabled: true,
    phase: 2,
  },
  {
    id: "monitor-subscription",
    name: "监控提醒订阅",
    emoji: "📡",
    category: "other",
    tagline: "降价 / 开票 / 考位提醒",
    desc: "定时监控 + 微信推送，按月订阅（二期上线）",
    cost: 0,
    accept: "",
    multiple: false,
    maxFiles: 0,
    maxSizeMB: 0,
    params: [],
    enabled: false,
    phase: 2,
  },
  {
    id: "invite-maker",
    name: "电子请柬生成器",
    emoji: "💌",
    category: "other",
    tagline: "婚礼 / 宝宝宴邀请函",
    desc: "选模板、填信息、生成专属 H5 请柬（三期上线）",
    cost: 0,
    accept: "image/*",
    multiple: false,
    maxFiles: 0,
    maxSizeMB: 0,
    params: [],
    enabled: false,
    phase: 3,
  },
  {
    id: "idphoto",
    name: "证件照制作",
    emoji: "🪪",
    category: "image",
    tagline: "AI 换底色 / 一寸二寸排版",
    desc: "AI 换底色并按一寸/二寸或自定义像素出图，可限制 KB、生成六寸排版和规格检查。报名要求请自行核对。先预览，再免费获取高清文件",
    cost: 0,
    previewFree: true,
    unlockCost: 4,
    accept: "image/*",
    multiple: false,
    maxFiles: 1,
    maxSizeMB: 20,
    params: [
      {
        key: "spec",
        label: "照片规格",
        type: "select",
        default: "1inch",
        options: [
          { value: "1inch", label: "一寸 295×413（简历/考试报名）" },
          { value: "2inch", label: "二寸 413×579（签证/职称）" },
          { value: "s2inch", label: "小二寸 413×531（部分考试/护照）" },
          { value: "all", label: "三种规格都出（一寸+二寸+小二寸）" },
          { value: "custom", label: "自定义像素" },
        ],
      },
      { key: "customW", label: "自定义宽度（像素）", type: "number", default: 295, min: 80, max: 2000, step: 1, showIf: { key: "spec", equals: "custom" } },
      { key: "customH", label: "自定义高度（像素）", type: "number", default: 413, min: 80, max: 2000, step: 1, showIf: { key: "spec", equals: "custom" } },
      { key: "minKB", label: "最小大小（KB）", type: "number", default: 0, min: 0, max: 2000, step: 1 },
      { key: "targetKB", label: "最大大小（KB）", type: "number", default: 0, min: 0, max: 2000, step: 1, help: "上下限填 0 表示不限。只调整电子照画质，保持像素；不对排版照限大小。" },
      {
        key: "bg",
        label: "背景色",
        type: "select",
        default: "white",
        options: [
          { value: "white", label: "白底" },
          { value: "blue", label: "蓝底" },
          { value: "red", label: "红底" },
          { value: "all", label: "三种底色都出（白/蓝/红）" },
        ],
      },
      {
        key: "layout",
        label: "六寸排版照",
        type: "select",
        default: "on",
        options: [
          { value: "on", label: "生成（可直接冲印）" },
          { value: "off", label: "不生成" },
        ],
      },
      {
        key: "personHeight",
        label: "人物高度占比（%）",
        type: "range",
        default: 72,
        min: 50,
        max: 90,
        step: 1,
        help: "默认约 72%。人物偏小可调大；头顶留白不足可调小。",
      },
      { key: "offsetX", label: "水平位置", type: "range", default: 0, min: -30, max: 30, step: 1, help: "正值向右，负值向左；受原图边界限制。" },
      { key: "offsetY", label: "垂直位置", type: "range", default: 0, min: -30, max: 30, step: 1, help: "正值向下，负值向上；用于微调头顶留白。" },
    ],
    enabled: true,
    phase: 2,
  },
  {
    id: "image-matting",
    name: "AI 抠图",
    emoji: "🪄",
    category: "image",
    tagline: "一键去背景，出透明底 PNG",
    desc: "AI 去背景，可统一成 800/1000 电商主图画布，批量输出透明底 PNG 或白底 JPG。先预览，再免费获取高清文件",
    cost: 0,
    previewFree: true,
    unlockCost: 2,
    accept: "image/*",
    multiple: true,
    maxFiles: 10,
    maxSizeMB: 20,
    maxTotalMB: 100,
    params: [
      {
        key: "bg",
        label: "输出底色",
        type: "select",
        default: "transparent",
        options: [
          { value: "transparent", label: "透明底 PNG" },
          { value: "white", label: "白底 JPG" },
        ],
      },
      {
        key: "canvas",
        label: "统一画布",
        type: "select",
        default: "original",
        options: [
          { value: "original", label: "保持原构图" },
          { value: "800", label: "电商主图 800×800" },
          { value: "1000", label: "电商主图 1000×1000" },
          { value: "custom", label: "自定义方形主图" },
        ],
      },
      { key: "side", label: "画布边长（像素）", type: "number", default: 1200, min: 300, max: 2000, showIf: { key: "canvas", equals: "custom" } },
      { key: "margin", label: "主图单侧留白（%）", type: "range", default: 5, min: 0, max: 30, step: 1, help: "选方形画布时，按主体长边等比缩放并居中。原构图不调整。" },
    ],
    enabled: true,
    phase: 2,
  },
  {
    id: "ocr",
    name: "图片文字识别",
    emoji: "🔤",
    category: "other",
    tagline: "印刷体提取 TXT / Excel",
    desc: "识别图片中的中文/英文印刷文字，按上传顺序合并；开头可免费预览，并可免费获取全文 TXT 与 Excel（按行/空隙切列，复杂表格请核对）",
    cost: 0,
    previewFree: true,
    unlockCost: 2,
    accept: "image/*",
    multiple: true,
    maxFiles: 20,
    maxSizeMB: 15,
    maxTotalMB: 100,
    params: [
      {
        key: "lang",
        label: "识别语言",
        type: "select",
        default: "zh",
        options: [
          { value: "zh", label: "中文（含英文）" },
          { value: "en", label: "英文" },
        ],
      },
    ],
    enabled: true,
    phase: 2,
  },
  {
    id: "office2pdf",
    name: "Office 转 PDF",
    emoji: "📑",
    category: "pdf",
    tagline: "Word/Excel/PPT 转 PDF",
    desc: "doc/docx/xls/xlsx/ppt/pptx 转 PDF，最大程度保留排版；转换失败返还账号额度",
    cost: 3,
    accept: ".doc,.docx,.xls,.xlsx,.ppt,.pptx",
    multiple: true,
    maxFiles: 10,
    maxSizeMB: 50,
    maxTotalMB: 200,
    params: [],
    enabled: true,
    phase: 2,
  },
  {
    id: "video-subtitle",
    name: "视频转字幕",
    emoji: "💬",
    category: "media",
    tagline: "语音转写，出 SRT，可烧录",
    desc: "whisper 本地识别视频/音频中的语音，输出 SRT 字幕与全文 TXT；视频可选把字幕烧进画面。开头可预览，完整文件可免费获取。单次素材建议 10 分钟以内",
    cost: 0,
    previewFree: true,
    unlockCost: 4,
    accept: "video/*,audio/*,.mkv,.avi,.flv,.webm,.mov,.wmv,.ts,.m4v,.3gp",
    multiple: false,
    maxFiles: 1,
    maxSizeMB: 300,
    params: [
      {
        key: "lang",
        label: "语言",
        type: "select",
        default: "auto",
        options: [
          { value: "auto", label: "自动检测" },
          { value: "zh", label: "中文" },
          { value: "en", label: "English" },
        ],
      },
      {
        key: "burn",
        label: "烧录到视频",
        type: "select",
        default: "off",
        options: [
          { value: "off", label: "不烧录（只出 SRT / TXT）" },
          { value: "on", label: "烧进画面（获取完整结果后下载 MP4）" },
        ],
        help: "仅视频有效；音频会自动跳过烧录。烧录会重编码，耗时更长。",
      },
    ],
    enabled: true,
    phase: 2,
  },
];

export function getTool(id: string): ToolDef | null {
  return TOOLS.find((t) => t.id === id) ?? null;
}

/** 首页推荐：优先展示能直接完成一件事的主力工具 */
export const FEATURED_TOOL_IDS = [
  "image-merge",
  "pdf2word",
  "video-subtitle",
] as const;

export const HOME_SCENES: { title: string; desc: string; toolId: string }[] = [
  { title: "考试报名照片", desc: "换底色、固定像素与 KB 区间", toolId: "idphoto" },
  { title: "报名照压到指定大小", desc: "压到 20KB、50KB 等限制", toolId: "image-shrink" },
  { title: "视频太大发不出去", desc: "压缩成更小的 MP4", toolId: "video-compress" },
  { title: "电商商品主图", desc: "批量白底、居中与统一留白", toolId: "image-matting" },
  { title: "图片转文字", desc: "截图识别，导出 TXT / Excel", toolId: "ocr" },
  { title: "PDF 上传超限", desc: "压到指定 MB，检查页数", toolId: "pdf-compress" },
];

const TOOL_KEYWORDS: Record<string, string[]> = {
  "video-compress": ["微信发不了", "视频太大", "压缩", "变小", "发微信"],
  "audio-extract": ["视频转mp3", "提取音频", "网课", "录音"],
  "audio-cut": ["铃声", "截取音频", "剪辑"],
  "video-convert": ["mov转mp4", "mkv", "avi", "格式转换"],
  "video-cut": ["截取视频", "剪一段"],
  "gif-maker": ["动图", "表情包"],
  "audio-convert": ["flac", "wav转mp3", "音频转换"],
  "pdf-merge": ["合并pdf", "发票", "扫描件"],
  "pdf-split": ["拆分pdf", "提取页"],
  img2pdf: ["图片转pdf", "交作业", "扫描件"],
  "pdf-stamp": ["页码", "pdf水印"],
  "pdf-organize": ["pdf排序", "pdf删除页", "pdf旋转", "页面整理", "提取页面"],
  "pdf-to-images": ["pdf转图片", "pdf转jpg", "pdf转png", "pdf截图"],
  "pdf-compress": ["pdf压缩", "pdf太大", "上传限制"],
  "image-compress": ["图片压缩", "照片太大"],
  "image-watermark": ["加水印", "防盗图"],
  "image-rename": ["批量改名", "重命名"],
  "image-convert": ["苹果照片", "heic", "webp转jpg", "iphone"],
  "image-shrink": ["报名照", "20kb", "50kb", "指定大小", "考试报名"],
  "image-resize": ["改尺寸", "像素"],
  "image-merge": ["拼图", "长图"],
  "image-split": ["九宫格", "切图"],
  pdf2word: ["pdf转word", "可编辑"],
  idphoto: ["证件照", "报名照", "一寸", "二寸", "换底色", "简历照"],
  "image-matting": ["抠图", "去背景", "白底图", "透明底", "商品白底"],
  ocr: ["文字识别", "图片转文字", "截图识别", "转excel"],
  office2pdf: ["word转pdf", "excel转pdf", "ppt转pdf"],
  "video-subtitle": ["字幕", "语音转文字", "srt", "会议录音", "会议记录"],
};

export function toolSearchText(tool: ToolDef): string {
  return [tool.id, tool.name, tool.tagline, tool.desc, ...(TOOL_KEYWORDS[tool.id] ?? [])]
    .join(" ")
    .toLowerCase();
}

export function unlockActionLabel(tool: Pick<ToolDef, "id" | "unlockCost">): string {
  const cost = tool.unlockCost ?? 0;
  const action =
    tool.id === "idphoto"
      ? "获取无水印证件照"
      : tool.id === "image-matting"
        ? "获取无水印抠图"
        : tool.id === "ocr"
          ? "导出完整文字及 Excel"
          : tool.id === "video-subtitle"
            ? "下载完整字幕和文字稿"
            : "获取高清文件";
  return FREE_SITE_MODE ? `${action}（免费）` : `${action}（${cost} 点）`;
}

export function nextToolsForFile(filename: string, currentId?: string): ToolDef[] {
  const name = filename.toLowerCase();
  const ids = /\.(png|jpe?g|webp|gif|bmp|avif)$/.test(name)
    ? ["image-shrink", "image-resize", "image-watermark", "image-rename", "image-compress", "image-convert", "image-matting", "ocr", "img2pdf", "idphoto"]
    : /\.pdf$/.test(name)
      ? ["pdf-organize", "pdf-to-images", "pdf-compress", "pdf-merge", "pdf-split", "pdf-stamp", "pdf2word"]
      : /\.(mp4|mov|mkv|avi|webm|m4v)$/.test(name)
        ? ["video-compress", "video-convert", "video-cut", "audio-extract", "gif-maker", "video-subtitle"]
        : /\.(mp3|m4a|wav|flac|ogg|aac)$/.test(name)
          ? ["audio-cut", "audio-convert", "video-subtitle"]
          : [];
  return ids
    .filter((id) => id !== currentId)
    .map((id) => getTool(id))
    .filter((t): t is ToolDef => !!t?.enabled)
    .slice(0, 8);
}

/** 这些工具需要真正解码图片，而 sharp 预编译包不支持 iPhone HEIC：提交前拦截并给出明确提示。
 *  image-convert 不在此列——它对 HEIC 有专门的 heif-convert 预处理链路 */
export const HEIC_UNSUPPORTED_TOOLS = new Set([
  "img2pdf",
  "image-compress",
  "image-watermark",
  "gif-maker",
  "image-shrink",
  "image-resize",
  "image-merge",
  "image-split",
  "idphoto",
  "image-matting",
]);

/**
 * 网站在线购买开关：当前仅支持闲鱼卡密兑换，设为 true 即恢复套餐购买入口
 * （同时需将 PAY_PROVIDER 配置为可用支付渠道）。
 */
export const ONLINE_PURCHASE_ENABLED = false;

/**
 * 点数套餐：网站在线购买与闲鱼卡密共用同一套面值体系。
 * priceCents 为人民币分；调价只改这里，收银台与闲鱼卡密生成预设同步生效。
 */
export type PointsPackage = {
  id: string;
  name: string;
  points: number;
  priceCents: number;
  perPoint: string;
  tagline: string;
  recommended: boolean;
};

export const POINTS_PACKAGES: PointsPackage[] = [
  {
    id: "starter",
    name: "体验包",
    points: 5,
    priceCents: 290,
    perPoint: "约 ¥0.6/点",
    tagline: "可压缩视频 2 次，或解锁证件照 1 次，均余 1 点",
    recommended: false,
  },
  {
    id: "standard",
    name: "标准包",
    points: 20,
    priceCents: 990,
    perPoint: "约 ¥0.5/点",
    tagline: "高频办公与电商修图主力，全站工具通用",
    recommended: true,
  },
  {
    id: "bulk",
    name: "畅享包",
    points: 60,
    priceCents: 1990,
    perPoint: "约 ¥0.33/点",
    tagline: "批量处理性价比之选，点数长期有效",
    recommended: false,
  },
  {
    id: "jumbo",
    name: "尊享包",
    points: 100,
    priceCents: 2990,
    perPoint: "约 ¥0.3/点",
    tagline: "重度用户与批量处理，AI 工具解锁更从容",
    recommended: false,
  },
];

export function getPointsPackage(id: string): PointsPackage | null {
  return POINTS_PACKAGES.find((p) => p.id === id) ?? null;
}

export function formatPrice(cents: number): string {
  return `¥${(cents / 100).toFixed(2).replace(/\.00$/, "")}`;
}
