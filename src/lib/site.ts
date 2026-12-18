export const SITE = {
  name: process.env.NEXT_PUBLIC_SITE_NAME || "EasyBox",
  description: "视频压缩、PDF 处理、图片批量、音频剪辑，卡密点数即用即走的在线工具箱",
};

/** 站点对外地址（robots/sitemap 用），部署时通过 NEXT_PUBLIC_SITE_URL 配置为带 https 的正式域名 */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/+$/, "");
