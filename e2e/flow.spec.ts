import { expect, test, type Page } from "@playwright/test";

/**
 * 主路径：注册 → 新建（填充示例）→ 等 worker 出结果 → 保留一条 → 导出。
 * 依赖后台已有 worker 进程。
 */

let unique = 0;
function uniqueEmail(prefix: string) {
  unique += 1;
  return `${prefix}-${Date.now()}-${unique}@e2e.local`;
}

async function register(page: Page, email: string) {
  await page.goto("/register");
  await page.getByLabel("邮箱").fill(email);
  await page.getByLabel("密码").fill("e2e12345");
  await page.getByRole("button", { name: "注册并登录" }).click();
  await expect(page).toHaveURL(/\/reviews$/);
}

test("注册 → 提交需求 → 等待审阅 → 保留问题 → 导出报告", async ({ page }) => {
  await register(page, uniqueEmail("flow"));

  await expect(page.getByText("还没有审阅记录")).toBeVisible();

  await page.getByRole("link", { name: "创建第一份审阅" }).click();
  await expect(page).toHaveURL(/\/reviews\/new$/);

  await page.getByLabel("标题").fill("E2E 活动配置后台需求");
  await page.getByRole("button", { name: "填充示例文档" }).click();
  await expect(page.getByText(/\/ 30000 字/)).toBeVisible();

  await page.getByRole("button", { name: "开始审阅" }).click();
  await expect(page).toHaveURL(/\/reviews\/[0-9a-f-]{36}$/);

  // 任务由后台 worker 处理；先看到"排队中/审阅中"，再到"审阅完成"
  await expect(page.getByText(/审阅完成，用时/)).toBeVisible({ timeout: 60_000 });

  const issueCards = page.getByTestId("issue-card");
  await expect(issueCards.first()).toBeVisible();
  const firstIssue = issueCards.first();

  // 等写入真正落到服务端再刷新，否则刷新会掐断还在飞的 PATCH
  const patched = page.waitForResponse(
    (response) =>
      response.url().includes("/api/issues/") && response.request().method() === "PATCH",
  );
  await firstIssue.getByRole("button", { name: "保留", exact: true }).click();
  expect((await patched).status()).toBe(200);
  await expect(firstIssue.getByText("已保留")).toBeVisible();

  // 刷新后决策仍在（持久化验证）
  await page.reload();
  await expect(page.getByText(/保留 1 ·/)).toBeVisible();

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "导出报告" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.md$/);
});

test("越权：B 打不开 A 的审阅", async ({ browser }) => {
  const contextA = await browser.newContext();
  const contextB = await browser.newContext();

  try {
    const pageA = await contextA.newPage();
    await register(pageA, uniqueEmail("alice"));

    await pageA.goto("/reviews/new");
    await pageA.getByLabel("标题").fill("A 的私有需求");
    await pageA.getByRole("button", { name: "填充示例文档" }).click();
    await pageA.getByRole("button", { name: "开始审阅" }).click();
    await expect(pageA).toHaveURL(/\/reviews\/[0-9a-f-]{36}$/);
    const privateUrl = pageA.url();

    const pageB = await contextB.newPage();
    await register(pageB, uniqueEmail("bob"));

    const response = await pageB.goto(privateUrl);
    // 不存在或不属于当前用户，一律 404：不暴露"这个 id 存在但不是你的"
    expect(response?.status()).toBe(404);
    await expect(pageB.getByText("404")).toBeVisible();
    await expect(pageB.getByText("A 的私有需求")).toHaveCount(0);
  } finally {
    await contextA.close();
    await contextB.close();
  }
});
