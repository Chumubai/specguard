/**
 * 种子数据：创建一个演示账号 + 一份跑完的审阅记录。
 * 只用假 provider，不花钱、不依赖网络；用途是让你一启动就有东西可截图。
 *
 * 账号：demo@specguard.local / demo1234
 */
import crypto from "node:crypto";
import { createAuth } from "../src/lib/auth";
import { getDb } from "../src/lib/db/client";
import { loadEnvFiles, readEnv } from "../src/lib/env";
import { createFakeProvider } from "../src/lib/llm/fake";
import { SAMPLE_DOC } from "../src/lib/sample";
import { createReview, startReview } from "../src/lib/services/reviews";
import { runOneJob } from "../src/lib/worker/runner";

const DEMO_EMAIL = "demo@specguard.local";
const DEMO_PASSWORD = "demo1234";

async function main() {
  loadEnvFiles();
  const env = readEnv();
  const { db, sqlite } = getDb();

  const auth = createAuth({
    sqlite,
    secret: env.authSecret,
    baseURL: env.authUrl,
  });

  let userId = (
    sqlite.prepare("select id from user where email = ?").get(DEMO_EMAIL) as
      | { id: string }
      | undefined
  )?.id;

  if (!userId) {
    const result = await auth.api.signUpEmail({
      body: { email: DEMO_EMAIL, password: DEMO_PASSWORD, name: "演示用户" },
    });
    userId = result.user.id;
    console.log(`[seed] 已创建演示账号 ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
  } else {
    console.log(`[seed] 演示账号已存在 ${DEMO_EMAIL}`);
  }

  const hash = crypto.createHash("sha256").update(SAMPLE_DOC.trim()).digest("hex");
  const existing = sqlite
    .prepare("select id from reviews where user_id = ? and source_hash = ?")
    .get(userId, hash) as { id: string } | undefined;

  if (existing) {
    console.log(`[seed] 示例审阅已存在（${existing.id}），跳过`);
    return;
  }

  const { review } = createReview(db, { id: userId }, {
    title: "示例：活动配置后台需求",
    sourceText: SAMPLE_DOC,
  });

  startReview(db, userId, review.id, { model: "fake" });
  const outcome = await runOneJob({
    db,
    getProvider: () => createFakeProvider(),
  });

  console.log(`[seed] 审阅 ${review.id} 状态：${outcome.processed ? outcome.status : "未处理"}`);
  console.log("[seed] 打开 http://localhost:3000/reviews 查看");
}

main().catch((err) => {
  console.error("[seed] failed:", err);
  process.exit(1);
});
