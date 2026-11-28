/**
 * 生成 README 用的截图。
 * 前置：pnpm dev 与 pnpm worker 都在跑，且已执行过 pnpm db:seed。
 * 用法：pnpm shots
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const BASE = process.env.SHOT_BASE_URL ?? "http://localhost:3000";
const EMAIL = process.env.SHOT_EMAIL ?? "demo@specguard.local";
const PASSWORD = process.env.SHOT_PASSWORD ?? "demo1234";
const OUT_DIR = path.join(process.cwd(), "docs", "screenshots");

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1_366, height: 768 } });
  const page = await context.newPage();

  try {
    await page.goto(`${BASE}/demo`, { waitUntil: "networkidle" });
    await page.screenshot({ path: path.join(OUT_DIR, "demo.png") });
    console.log("[shots] demo.png");

    await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
    await page.getByLabel("邮箱").fill(EMAIL);
    await page.getByLabel("密码").fill(PASSWORD);
    await page.getByRole("button", { name: "登录" }).click();
    await page.waitForURL(/\/reviews$/, { timeout: 15_000 });

    await page.screenshot({ path: path.join(OUT_DIR, "reviews.png") });
    console.log("[shots] reviews.png");

    const firstReview = page.locator("ul a").first();
    if (await firstReview.count()) {
      await firstReview.click();
      await page.waitForURL(/\/reviews\/[0-9a-f-]{36}$/, { timeout: 15_000 });
      // 有 worker 时任务已完成；给结果渲染留一点时间
      await page.waitForTimeout(1_500);
      await page.screenshot({ path: path.join(OUT_DIR, "review-detail.png") });
      console.log("[shots] review-detail.png");
    } else {
      console.warn("[shots] 没有审阅记录，先跑 pnpm db:seed");
    }

    await page.goto(`${BASE}/settings`, { waitUntil: "networkidle" });
    await page.screenshot({ path: path.join(OUT_DIR, "settings.png") });
    console.log("[shots] settings.png");
  } finally {
    await context.close();
    await browser.close();
  }
}

main().catch((err) => {
  console.error("[shots] failed:", err);
  process.exit(1);
});
