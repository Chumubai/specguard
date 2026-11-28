import { buildUserMessage, getSystemPrompt } from "./prompt";
import {
  LlmError,
  type LlmProvider,
  type LlmReviewRequest,
  type LlmReviewResponse,
  type ProviderPing,
} from "./provider";

/**
 * OpenAI 兼容的 chat/completions 客户端。
 * DeepSeek / 硅基流动 / OpenAI 都走这一份代码，差异用三个开关表达：
 * - sendThinking：DeepSeek 专有的 thinking 参数（关掉思考链）
 * - sendMaxTokens：OpenAI 新模型要求 max_completion_tokens，发错会 400，所以这家不发
 * - label：写进 job.model 的来源标签
 */
export interface CompatibleProviderOptions {
  apiKey: string;
  model: string;
  baseUrl?: string;
  label?: string;
  timeoutMs?: number;
  maxOutputTokens?: number;
  sendThinking?: boolean;
  sendMaxTokens?: boolean;
}

export function createOpenAiCompatibleProvider(
  opts: CompatibleProviderOptions,
): LlmProvider {
  const baseUrl = (opts.baseUrl ?? "https://api.deepseek.com").replace(/\/$/, "");
  const model = opts.model;
  const timeoutMs = opts.timeoutMs ?? 60_000;
  const maxOutputTokens = opts.maxOutputTokens ?? 4_000;
  const sendThinking = opts.sendThinking ?? false;
  const sendMaxTokens = opts.sendMaxTokens ?? true;
  const name = opts.label ?? `compatible:${model}`;

  function baseBody(): Record<string, unknown> {
    const body: Record<string, unknown> = { model, stream: false };
    if (sendThinking) {
      // 结构化抽取不需要思考链；开着会显著拖慢并多烧输出 token
      body.thinking = { type: "disabled" };
    }
    return body;
  }

  async function post(payload: Record<string, unknown>, timeout: number): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      return await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${opts.apiKey}`,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch (err) {
      if (controller.signal.aborted) {
        throw new LlmError("llm_timeout", `模型请求超过 ${timeout}ms`, { retryable: true });
      }
      throw new LlmError("llm_upstream", `模型请求失败：${asMessage(err)}`, {
        retryable: true,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    name,

    async review({ blocks, repair }: LlmReviewRequest): Promise<LlmReviewResponse> {
      const startedAt = Date.now();
      const body = {
        ...baseBody(),
        messages: [
          { role: "system", content: getSystemPrompt() },
          { role: "user", content: buildUserMessage(blocks, repair) },
        ],
        response_format: { type: "json_object" },
        ...(sendMaxTokens ? { max_tokens: maxOutputTokens } : {}),
      };

      const response = await post(body, timeoutMs);
      if (!response.ok) throw mapHttpError(response.status);

      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };

      return {
        raw: data.choices?.[0]?.message?.content ?? "",
        latencyMs: Date.now() - startedAt,
        inputTokens: data.usage?.prompt_tokens,
        outputTokens: data.usage?.completion_tokens,
      };
    },

    /** 设置页「测试连接」用：发一次最小请求，确认 key/地址/模型名三者都对 */
    async ping(): Promise<ProviderPing> {
      const startedAt = Date.now();
      const body = {
        ...baseBody(),
        messages: [{ role: "user", content: "ping" }],
        ...(sendMaxTokens ? { max_tokens: 1 } : {}),
      };

      const response = await post(body, 10_000);
      if (!response.ok) throw mapHttpError(response.status);

      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const reply = data.choices?.[0]?.message?.content ?? "";
      return {
        ok: true,
        latencyMs: Date.now() - startedAt,
        message: reply ? `连接正常（模型回复 ${reply.slice(0, 20)}）` : "连接正常",
      };
    },
  };
}

/** 环境变量里配置的 DeepSeek：保留原名字，行为不变 */
export function createDeepseekProvider(opts: {
  apiKey: string;
  baseUrl?: string;
  model?: string;
  label?: string;
  timeoutMs?: number;
  maxOutputTokens?: number;
}): LlmProvider {
  const model = opts.model ?? "deepseek-flash";
  return createOpenAiCompatibleProvider({
    ...opts,
    model,
    label: opts.label ?? `deepseek:${model}`,
    sendThinking: true,
    sendMaxTokens: true,
  });
}

function mapHttpError(status: number): LlmError {
  if (status === 429) {
    return new LlmError("llm_rate_limited", "模型限流（429）", { retryable: true, status });
  }
  if (status === 401 || status === 403) {
    return new LlmError("llm_auth", "API Key 无效或无权限", { retryable: false, status });
  }
  if (status === 402) {
    return new LlmError("llm_billing", "账户余额不足（402）", { retryable: false, status });
  }
  if (status >= 500) {
    return new LlmError("llm_upstream", `模型服务异常（${status}）`, {
      retryable: true,
      status,
    });
  }
  return new LlmError("llm_upstream", `模型请求被拒绝（${status}）`, {
    retryable: false,
    status,
  });
}

function asMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
