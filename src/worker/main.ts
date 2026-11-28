/**
 * worker 进程：与 web 分离部署/启动，负责领取任务、调模型、写结果。
 * 用法：
 *   pnpm worker          # 常驻轮询
 *   pnpm worker --once   # 只处理一轮（调试/脚本用）
 */
import { getDb } from "../lib/db/client";
import { loadEnvFiles, readEnv } from "../lib/env";
import { resolveProviderForUser } from "../lib/llm/resolve";
import { runOneJob } from "../lib/worker/runner";

const IDLE_POLL_MS = 1_000;

async function main(): Promise<void> {
  loadEnvFiles();
  const env = readEnv();

  if (env.llmProvider === "fake") {
    console.warn(
      "[worker] 环境变量里没有 DEEPSEEK_API_KEY：未在设置页配置凭据的用户会走假 provider（关键词规则）",
    );
  }

  const { db } = getDb();
  const once = process.argv.includes("--once");

  console.log(
    `[worker] started（凭据按用户解析：设置页 > 环境变量 > 假 provider）db=${env.dbPath}`,
  );

  let stopping = false;
  const stop = () => {
    if (stopping) process.exit(0);
    stopping = true;
    console.log("[worker] 收到退出信号，处理完当前任务后停止…");
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  while (!stopping) {
    let outcome;
    try {
      outcome = await runOneJob({
        db,
        getProvider: (userId) => resolveProviderForUser(db, userId),
      });
    } catch (err) {
      console.error("[worker] 未捕获错误：", err);
      await sleep(IDLE_POLL_MS);
      continue;
    }

    if (once) break;

    if (!outcome.processed) {
      await sleep(IDLE_POLL_MS);
    }
  }

  console.log("[worker] stopped");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

main().catch((err) => {
  console.error("[worker] fatal:", err);
  process.exit(1);
});
