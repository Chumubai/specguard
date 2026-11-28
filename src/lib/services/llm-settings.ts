import type { AppDb } from "../db/client";
import { decryptSecret, encryptSecret, maskSecret } from "../crypto/secrets";
import { LLM_PRESETS, isLlmPresetId, type LlmPresetId } from "../domain/llm-presets";
import { readEnv, type AppEnv } from "../env";
import { ApiError } from "../http/errors";
import { createOpenAiCompatibleProvider } from "../llm/deepseek";
import { isLlmError } from "../llm/provider";
import { describeProvider, type ProviderSource } from "../llm/resolve";
import {
  deleteLlmSetting,
  getLlmSetting,
  logSettingsEvent,
  upsertLlmSetting,
} from "../repos/llm-settings";

/**
 * 用户 LLM 配置的读写。
 * 对外只暴露掩码与来源；明文 key 只在「加密写入」和「测试连接/调用模型」时短暂存在。
 */

export interface SettingsView {
  configured: boolean;
  preset: LlmPresetId | null;
  model: string | null;
  keyHint: string | null;
  updatedAt: number | null;
  source: ProviderSource;
  descriptor: string;
  decryptError: boolean;
  warning: string | null;
}

export interface SettingsInput {
  preset: string;
  model: string;
  apiKey?: string | null;
}

export function getSettingsView(
  db: AppDb,
  userId: string,
  env: AppEnv = readEnv(),
): SettingsView {
  const row = getLlmSetting(db, userId);
  const desc = describeProvider(db, userId, env);

  let warning: string | null = null;
  if (env.authSecretIsFallback) {
    warning =
      "BETTER_AUTH_SECRET 仍是开发默认值，加密强度等于没有；请生成随机值写入 .env.local 后重启。";
  } else if (desc.decryptError) {
    warning = "已保存的 API Key 无法解密（可能更换过 BETTER_AUTH_SECRET），请重新填写。";
  }

  return {
    configured: Boolean(row),
    preset: desc.preset,
    model: desc.model,
    keyHint: row?.keyHint ?? null,
    updatedAt: row?.updatedAt ?? null,
    source: desc.source,
    descriptor: desc.descriptor,
    decryptError: desc.decryptError,
    warning,
  };
}

export function saveSettings(
  db: AppDb,
  userId: string,
  input: SettingsInput,
  env: AppEnv = readEnv(),
  now = Date.now(),
): SettingsView {
  const { preset, model, apiKey } = normalizeInput(input);
  const existing = getLlmSetting(db, userId);

  let apiKeyCipher: string;
  let keyHint: string;

  if (apiKey) {
    apiKeyCipher = encryptSecret(apiKey, env.authSecret);
    keyHint = maskSecret(apiKey);
  } else {
    if (!existing) {
      throw new ApiError("invalid_key", "请填写 API Key", 400);
    }
    if (decryptSecret(existing.apiKeyCipher, env.authSecret) === null) {
      throw new ApiError("invalid_key", "已保存的密钥无法解密，请重新填写", 400);
    }
    apiKeyCipher = existing.apiKeyCipher;
    keyHint = existing.keyHint;
  }

  upsertLlmSetting(db, {
    userId,
    preset,
    model,
    apiKeyCipher,
    keyHint,
    now,
  });

  // 审计只记元信息：供应商、模型、这次有没有换 key；不记 key 本体
  logSettingsEvent(db, {
    userId,
    type: "llm_settings_saved",
    payload: { preset, model, keyChanged: Boolean(apiKey) },
    now,
  });

  return getSettingsView(db, userId, env);
}

export function clearSettings(
  db: AppDb,
  userId: string,
  env: AppEnv = readEnv(),
  now = Date.now(),
): SettingsView {
  const removed = deleteLlmSetting(db, userId);
  if (removed) {
    logSettingsEvent(db, { userId, type: "llm_settings_cleared", now });
  }
  return getSettingsView(db, userId, env);
}

export interface TestResult {
  ok: true;
  provider: LlmPresetId;
  model: string;
  latencyMs: number;
  message: string;
}

export async function testConnection(
  db: AppDb,
  userId: string,
  input: SettingsInput,
  env: AppEnv = readEnv(),
  now: () => number = Date.now,
): Promise<TestResult> {
  const { preset, model, apiKey } = normalizeInput(input);
  const stored = getLlmSetting(db, userId);
  const key =
    apiKey || (stored ? decryptSecret(stored.apiKeyCipher, env.authSecret) : null) || "";

  if (!key) {
    throw new ApiError("invalid_key", "请先填写 API Key 再测试", 400);
  }

  const presetDef = LLM_PRESETS[preset];
  const provider = createOpenAiCompatibleProvider({
    apiKey: key,
    model,
    baseUrl: presetDef.baseUrl,
    label: `test:${preset}:${model}`,
    sendThinking: presetDef.request.thinking,
    sendMaxTokens: presetDef.request.maxTokens,
  });

  try {
    const pong = await provider.ping();
    logSettingsEvent(db, {
      userId,
      type: "llm_test_ok",
      payload: { preset, model, latencyMs: pong.latencyMs },
      now: now(),
    });
    return {
      ok: true,
      provider: preset,
      model,
      latencyMs: pong.latencyMs,
      message: pong.message,
    };
  } catch (err) {
    if (isLlmError(err)) {
      logSettingsEvent(db, {
        userId,
        type: "llm_test_failed",
        payload: { preset, model, code: err.code },
        now: now(),
      });
      throw new ApiError(err.code, err.message, 400);
    }
    throw err;
  }
}

function normalizeInput(input: SettingsInput): {
  preset: LlmPresetId;
  model: string;
  apiKey: string;
} {
  if (!isLlmPresetId(input.preset)) {
    throw new ApiError("invalid_preset", "未知的供应商", 400);
  }

  const model = (input.model ?? "").trim();
  if (!model) {
    throw new ApiError("invalid_model", "模型名不能为空", 400);
  }
  if (model.length > 120) {
    throw new ApiError("invalid_model", "模型名过长（最多 120 字符）", 400);
  }

  const apiKey = (input.apiKey ?? "").trim();
  if (apiKey && (apiKey.length < 8 || apiKey.length > 200)) {
    throw new ApiError("invalid_key", "API Key 长度不合法（8–200 字符）", 400);
  }

  return { preset: input.preset, model, apiKey };
}
