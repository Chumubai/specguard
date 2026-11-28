import type { Block } from "../domain/blocks";
import type { JobErrorCode } from "../domain/constants";

export interface LlmReviewRequest {
  blocks: Block[];
  /** 第二次尝试时置 true：把「上次不是合法 JSON」的纠错提示加进去 */
  repair?: boolean;
}

export interface LlmReviewResponse {
  raw: string;
  latencyMs: number;
  inputTokens?: number;
  outputTokens?: number;
}

export interface ProviderPing {
  ok: boolean;
  latencyMs: number;
  message: string;
}

export interface LlmProvider {
  readonly name: string;
  review(request: LlmReviewRequest): Promise<LlmReviewResponse>;
  /** 设置页「测试连接」：确认 key、baseUrl、模型名三者可用 */
  ping(): Promise<ProviderPing>;
}

/** 带分类的模型错误：worker 靠 code + retryable 决定重试还是直接失败 */
export class LlmError extends Error {
  readonly code: JobErrorCode;
  readonly retryable: boolean;
  readonly status?: number;

  constructor(
    code: JobErrorCode,
    message: string,
    options: { retryable: boolean; status?: number },
  ) {
    super(message);
    this.name = "LlmError";
    this.code = code;
    this.retryable = options.retryable;
    this.status = options.status;
  }
}

export function isLlmError(err: unknown): err is LlmError {
  return err instanceof LlmError;
}
