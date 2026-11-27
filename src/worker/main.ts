/**
 * worker 进程：与 web 分离部署/启动，负责领取任务、调模型、写结果。
 * 用法：
 *   pnpm worker          # 常驻轮询
 *   pnpm worker --once   # 只处理一轮（调试/脚本用）
 */
import { getDb } from "../lib/db/client";
import { loadEnvFiles, readEnv } from "../lib/env";
import { createProviderFromEnv } from "../lib/llm";
import { runOneJob } from "../lib/worker/runner";

const IDLE_POLL_MS = 1_000;

async function main(): Promise<void> {
  loadEnvFiles();
  const env = readEnv();

  if (env.llmProvider === "fake") {
    console.warn(
      "[worker] 未配置 DEEPSEEK_API_KEY 或 LLM_PROVIDER=fake：使用假 provider（结果为关键词规则，不是真实模型）",
    );
  }

  const { db } = getDb();
  const provider = createProviderFromEnv();
  const once = process.argv.includes("--once");

  console.log(`[worker] started provider=${provider.name} db=${env.dbPath}`);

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
      outcome = await runOneJob({ db, provider });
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
