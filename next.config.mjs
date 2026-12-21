/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: [
    "sharp",
    "ffmpeg-static",
    "pdf-lib",
    "jszip",
    "mysql2",
    "nodemailer",
    "onnxruntime-node",
    "tesseract.js",
    "pdfjs-dist",
    "docx",
  ],
  webpack: (config, { nextRuntime }) => {
    if (nextRuntime === "edge") {
      // instrumentation.ts 仅在 nodejs 运行时使用（内部有 NEXT_RUNTIME 守卫），
      // 但 dev 模式不裁剪死分支，Edge 编译目标仍会打包其动态引入的 store/cleanup。
      // 内置模块用 fallback 置空；mysql2/nodemailer 能正常解析到文件，必须用 alias 强制置空，
      // 否则会一路打包到 require("node:diagnostics_channel")/require("node:child_process") 报 UnhandledSchemeError。
      config.resolve.alias = {
        ...config.resolve.alias,
        mysql2: false,
        nodemailer: false,
      };
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        path: false,
        crypto: false,
      };
    }
    return config;
  },
};

export default nextConfig;
