import { defineConfig, devices } from "@playwright/test";

/**
 * E2E 只覆盖两条：主路径 + 越权。
 * 前置：worker 必须已经在跑（pnpm worker），否则任务会停在 queued。
 */
/** 项目只保证桌面 1366×768 起；不做移动端（D21） */
const VIEWPORT = { width: 1_366, height: 768 };

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3000",
    trace: "off",
    screenshot: "only-on-failure",
    viewport: VIEWPORT,
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], viewport: VIEWPORT } },
    { name: "firefox", use: { ...devices["Desktop Firefox"], viewport: VIEWPORT } },
  ],
  webServer: {
    command: "pnpm dev",
    url: "http://127.0.0.1:3000",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
