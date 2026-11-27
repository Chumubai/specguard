import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // better-sqlite3 是原生模块，必须交给 Node 直接 require，不能被 bundler 打包
  serverExternalPackages: ["better-sqlite3"],
  // Playwright 用 127.0.0.1 访问时，Next 16 会拦截跨源的 dev 资源，导致客户端脚本不加载
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  // 截图时不显示开发指示器
  devIndicators: false,
};

export default nextConfig;
