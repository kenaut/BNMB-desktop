import { defineConfig } from "vitest/config";
// @ts-expect-error 构建配置运行在 Node 环境；项目未安装 @types/node，运行时由 Vite 提供
import { readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";

/** 版本号与 Tauri 工程保持单一来源：构建时读取 package.json */
const packageJson = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
) as { version: string };

export default defineConfig({
  // Tauri 以自定义协议加载前端，资源必须使用相对路径
  base: "./",
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(packageJson.version),
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
  server: {
    port: 1420,
    strictPort: true,
    host: "127.0.0.1",
    // 本地开发把 /api 转发到 wrangler dev，保持同源以便 Cookie 正常工作
    proxy: {
      "/api": "http://127.0.0.1:8787",
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
  },
});
