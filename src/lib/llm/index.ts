import { readEnv } from "../env";
import { createDeepseekProvider } from "./deepseek";
import { createFakeProvider } from "./fake";
import type { LlmProvider } from "./provider";

export function createProviderFromEnv(overrides?: Partial<{ provider: "deepseek" | "fake" }>): LlmProvider {
  const env = readEnv();
  const provider = overrides?.provider ?? env.llmProvider;

  if (provider === "fake") {
    return createFakeProvider();
  }

  if (!env.deepseekApiKey) {
    throw new Error(
      "LLM_PROVIDER=deepseek 但没有配置 DEEPSEEK_API_KEY；想离线跑请设 LLM_PROVIDER=fake",
    );
  }

  return createDeepseekProvider({
    apiKey: env.deepseekApiKey,
    baseUrl: env.deepseekBaseUrl,
    model: env.deepseekModel,
  });
}

export { createDeepseekProvider } from "./deepseek";
export { createFakeProvider, type FakeMode } from "./fake";
export type { LlmProvider } from "./provider";

/** 写进 job.model 的标签，便于审计「这条结果是谁产出的」 */
export function currentModelLabel(): string {
  const env = readEnv();
  return env.llmProvider === "fake" ? "fake" : `deepseek:${env.deepseekModel}`;
}
