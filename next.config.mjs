/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ["sharp", "ffmpeg-static", "pdf-lib", "jszip"],
  webpack: (config, { nextRuntime }) => {
    if (nextRuntime === "edge") {
      // instrumentation.ts 仅在 nodejs 运行时使用（内部有 NEXT_RUNTIME 守卫），
      // 但 Edge 编译目标仍会打包其动态引入的 store/cleanup，这里放空内置模块避免编译失败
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
