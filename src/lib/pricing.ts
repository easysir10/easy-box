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
  { id: "all", label: "全部工具" },
  { id: "media", label: "音视频处理" },
  { id: "pdf", label: "PDF 文档" },
  { id: "image", label: "图片批量" },
];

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
};

export const TOOLS: ToolDef[] = [
  {
    id: "video-compress",
    name: "视频压缩",
    emoji: "🎬",
    category: "media",
    tagline: "微信发不出去？压到能发为止",
    desc: "输出 MP4(H.264+AAC)，兼容微信/QQ/网盘传输，可选压缩强度",
    cost: 2,
    accept: "video/*",
    multiple: false,
    maxFiles: 1,
    maxSizeMB: 500,
    params: [
      {
        key: "level",
        label: "压缩强度",
        type: "select",
        default: "balanced",
        options: [
          { value: "high", label: "高清优先（体积略大）" },
          { value: "balanced", label: "均衡（推荐）" },
          { value: "extreme", label: "极限压缩（画质有损）" },
        ],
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
    maxSizeMB: 500,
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
    cost: 2,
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
    cost: 1,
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

  // ---- 二期 / 三期占位（后台可随时启用新模块）----
  {
    id: "pdf2word",
    name: "PDF 转 Word",
    emoji: "📝",
    category: "pdf",
    tagline: "可编辑文档转换",
    desc: "基于 LibreOffice 的文档转换（二期上线）",
    cost: 2,
    accept: "application/pdf,.pdf",
    multiple: false,
    maxFiles: 1,
    maxSizeMB: 100,
    params: [],
    enabled: false,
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
    name: "证件照排版",
    emoji: "🪪",
    category: "image",
    tagline: "换底色 / 一寸二寸拼版",
    desc: "证件照规格处理，处理完自动删除（三期上线）",
    cost: 0,
    accept: "image/*",
    multiple: false,
    maxFiles: 1,
    maxSizeMB: 20,
    params: [],
    enabled: false,
    phase: 3,
  },
  {
    id: "video-subtitle",
    name: "视频转文字字幕",
    emoji: "💬",
    category: "media",
    tagline: "语音转写 + SRT 字幕",
    desc: "语音识别生成字幕文件（三期上线）",
    cost: 0,
    accept: "video/*,audio/*",
    multiple: false,
    maxFiles: 1,
    maxSizeMB: 500,
    params: [],
    enabled: false,
    phase: 3,
  },
];

export function getTool(id: string): ToolDef | null {
  return TOOLS.find((t) => t.id === id) ?? null;
}

/** 这些工具需要真正解码图片，而 sharp 预编译包不支持 iPhone HEIC：提交前拦截并给出明确提示 */
export const HEIC_UNSUPPORTED_TOOLS = new Set(["img2pdf", "image-compress", "image-watermark"]);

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
    tagline: "首次尝鲜，应急处理 2~5 次刚好够用",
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
];

export function getPointsPackage(id: string): PointsPackage | null {
  return POINTS_PACKAGES.find((p) => p.id === id) ?? null;
}

export function formatPrice(cents: number): string {
  return `¥${(cents / 100).toFixed(2).replace(/\.00$/, "")}`;
}
