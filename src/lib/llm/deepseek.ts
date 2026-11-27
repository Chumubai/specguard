import { buildUserMessage, getSystemPrompt } from "./prompt";
import { LlmError, type LlmProvider, type LlmReviewRequest, type LlmReviewResponse } from "./provider";

/**
 * DeepSeek 的 OpenAI 兼容接口。
 * 直接用 fetch 而不是 openai SDK：thinking 是非标准参数，SDK 各版本对它的处理位置不一致。
 */
export interface DeepseekOptions {
  apiKey: string;
  baseUrl?: string;
  model?: string;
  timeoutMs?: number;
  maxOutputTokens?: number;
}

export function createDeepseekProvider(opts: DeepseekOptions): LlmProvider {
  const baseUrl = (opts.baseUrl ?? "https://api.deepseek.com").replace(/\/$/, "");
  const model = opts.model ?? "deepseek-flash";
  const timeoutMs = opts.timeoutMs ?? 60_000;
  const maxOutputTokens = opts.maxOutputTokens ?? 4_000;

  return {
    name: `deepseek:${model}`,
    async review({ blocks, repair }: LlmReviewRequest): Promise<LlmReviewResponse> {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const startedAt = Date.now();

      try {
        const response = await fetch(`${baseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${opts.apiKey}`,
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: "system", content: getSystemPrompt() },
              { role: "user", content: buildUserMessage(blocks, repair) },
            ],
            response_format: { type: "json_object" },
            // 关键：结构化抽取不需要思考链；开着会显著拖慢并多烧输出 token
            thinking: { type: "disabled" },
            max_tokens: maxOutputTokens,
            temperature: 0.2,
            stream: false,
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          throw mapHttpError(response.status);
        }

        const data = (await response.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number };
        };

        const raw = data.choices?.[0]?.message?.content ?? "";
        return {
          raw,
          latencyMs: Date.now() - startedAt,
          inputTokens: data.usage?.prompt_tokens,
          outputTokens: data.usage?.completion_tokens,
        };
      } catch (err) {
        if (err instanceof LlmError) throw err;
        if (controller.signal.aborted) {
          throw new LlmError("llm_timeout", `模型请求超过 ${timeoutMs}ms`, {
            retryable: true,
          });
        }
        throw new LlmError("llm_upstream", `模型请求失败：${asMessage(err)}`, {
          retryable: true,
        });
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

function mapHttpError(status: number): LlmError {
  if (status === 429) {
    return new LlmError("llm_rate_limited", "模型限流（429）", {
      retryable: true,
      status,
    });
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
