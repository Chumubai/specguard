/**
 * 环境变量读取。
 * Next 运行时自己会加载 .env.local，但脚本（migrate / worker / seed / eval）不会，
 * 所以这里提供显式加载，保证"同一份配置在三处行为一致"。
 */

const DEV_FALLBACK_SECRET =
  "specguard-dev-only-secret-do-not-use-in-production-0123456789";

export function loadEnvFiles(files: string[] = [".env.local", ".env"]): void {
  for (const file of files) {
    try {
      process.loadEnvFile(file);
    } catch {
      // 文件不存在就跳过：CI 与测试环境只靠进程环境变量
    }
  }
}

export interface AppEnv {
  dbPath: string;
  authSecret: string;
  /** 是否在用源码里的开发默认值：是的话 LLM key 的加密强度等于没有，设置页要警告 */
  authSecretIsFallback: boolean;
  authUrl: string;
  deepseekApiKey: string;
  deepseekBaseUrl: string;
  deepseekModel: string;
  llmProvider: "deepseek" | "fake";
}

export function readEnv(): AppEnv {
  const apiKey = (process.env.DEEPSEEK_API_KEY ?? "").trim();
  const forced = (process.env.LLM_PROVIDER ?? "").trim().toLowerCase();

  let llmProvider: "deepseek" | "fake";
  if (forced === "fake" || forced === "deepseek") {
    llmProvider = forced;
  } else {
    llmProvider = apiKey ? "deepseek" : "fake";
  }

  let authSecret = (process.env.BETTER_AUTH_SECRET ?? "").trim();
  const authSecretIsFallback = authSecret.length === 0;
  if (!authSecret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("BETTER_AUTH_SECRET 未配置：生产环境不允许使用开发默认值");
    }
    authSecret = DEV_FALLBACK_SECRET;
  }

  return {
    dbPath: (process.env.DATABASE_PATH ?? "./data/app.db").trim(),
    authSecret,
    authSecretIsFallback,
    authUrl: (process.env.BETTER_AUTH_URL ?? "http://localhost:3000").trim(),
    deepseekApiKey: apiKey,
    deepseekBaseUrl: (process.env.DEEPSEEK_BASE_URL ?? "https://api.deepseek.com").trim(),
    deepseekModel: (process.env.DEEPSEEK_MODEL ?? "deepseek-flash").trim(),
    llmProvider,
  };
}
