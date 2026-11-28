import type { AppDb } from "../db/client";
import { decryptSecret } from "../crypto/secrets";
import { LLM_PRESETS, type LlmPresetId } from "../domain/llm-presets";
import { readEnv, type AppEnv } from "../env";
import { getLlmSetting } from "../repos/llm-settings";
import { createDeepseekProvider, createOpenAiCompatibleProvider } from "./deepseek";
import { createFakeProvider } from "./fake";
import { LlmError, type LlmProvider } from "./provider";

/**
 * 凭据解析：用户配置 > 环境变量 > 假 provider。
 * 关键约束（决策 D19）：用户配置存在但不可用时**不回退**，
 * 否则任务失败时根本不知道用的是哪把 key。
 */

export type ProviderSource = "user" | "env" | "fake";

export class LlmConfigError extends LlmError {
  constructor(message: string) {
    super("llm_config", message, { retryable: false });
  }
}

export interface ProviderDescription {
  source: ProviderSource;
  /** 写进 job.model 的标签，例如 user:deepseek:deepseek-flash */
  descriptor: string;
  preset: LlmPresetId | null;
  model: string | null;
  decryptError: boolean;
}

export function describeProvider(
  db: AppDb,
  userId: string,
  env: AppEnv = readEnv(),
): ProviderDescription {
  const row = getLlmSetting(db, userId);
  if (row) {
    const preset = LLM_PRESETS[row.preset as LlmPresetId];
    const decryptError = decryptSecret(row.apiKeyCipher, env.authSecret) === null;

    if (!preset || decryptError) {
      return {
        source: "user",
        descriptor: "user:invalid",
        preset: preset?.id ?? null,
        model: row.model,
        decryptError,
      };
    }

    return {
      source: "user",
      descriptor: `user:${preset.id}:${row.model}`,
      preset: preset.id,
      model: row.model,
      decryptError: false,
    };
  }

  if (env.deepseekApiKey) {
    return {
      source: "env",
      descriptor: `env:deepseek:${env.deepseekModel}`,
      preset: "deepseek",
      model: env.deepseekModel,
      decryptError: false,
    };
  }

  return { source: "fake", descriptor: "fake", preset: null, model: null, decryptError: false };
}

export function resolveProviderForUser(
  db: AppDb,
  userId: string,
  env: AppEnv = readEnv(),
): LlmProvider {
  const row = getLlmSetting(db, userId);

  if (!row) {
    if (env.deepseekApiKey) {
      return createDeepseekProvider({
        apiKey: env.deepseekApiKey,
        baseUrl: env.deepseekBaseUrl,
        model: env.deepseekModel,
        label: `env:deepseek:${env.deepseekModel}`,
      });
    }
    return createFakeProvider();
  }

  const preset = LLM_PRESETS[row.preset as LlmPresetId];
  if (!preset) {
    throw new LlmConfigError("已保存的供应商不受支持，请到设置页重新选择");
  }

  const apiKey = decryptSecret(row.apiKeyCipher, env.authSecret);
  if (!apiKey) {
    throw new LlmConfigError(
      "已保存的 API Key 无法解密（可能更换过 BETTER_AUTH_SECRET），请到设置页重新填写",
    );
  }

  return createOpenAiCompatibleProvider({
    apiKey,
    model: row.model,
    baseUrl: preset.baseUrl,
    label: `user:${preset.id}:${row.model}`,
    sendThinking: preset.request.thinking,
    sendMaxTokens: preset.request.maxTokens,
  });
}
