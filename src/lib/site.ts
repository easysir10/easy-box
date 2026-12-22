export const SITE = {
  name: process.env.NEXT_PUBLIC_SITE_NAME || "EasyBox",
  description: "视频压缩、PDF 处理、图片批量、音频剪辑等免费在线工具，支持每日免费额度与用完即删的文件保护",
  operator: process.env.NEXT_PUBLIC_OPERATOR_NAME || "easysir10",
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL || "easysir10@qq.com",
  sourceUrl: process.env.NEXT_PUBLIC_SOURCE_URL || "https://github.com/easysir10/easy-box",
};

/** 站点对外地址（robots/sitemap 用），部署时通过 NEXT_PUBLIC_SITE_URL 配置为带 https 的正式域名 */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/+$/, "");
