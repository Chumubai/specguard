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

export { createDeepseekProvider, createOpenAiCompatibleProvider } from "./deepseek";
export { createFakeProvider, type FakeMode } from "./fake";
export { resolveProviderForUser, describeProvider } from "./resolve";
export type { LlmProvider } from "./provider";
