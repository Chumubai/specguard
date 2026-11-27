import type { Category, Severity } from "../domain/constants";
import type { CandidateIssue } from "../domain/validation";
import { parseIssueBatch } from "./schema";

export type ParseErrorCode = "EMPTY_CONTENT" | "INVALID_JSON" | "SCHEMA_MISMATCH";

export class LlmParseError extends Error {
  readonly code: ParseErrorCode;
  readonly sample: string;

  constructor(code: ParseErrorCode, message: string, sample = "") {
    super(message);
    this.name = "LlmParseError";
    this.code = code;
    this.sample = sample;
  }
}

export interface ParsedBatch {
  candidates: CandidateIssue[];
  /** 逐条校验时被丢掉的条数（不影响整批） */
  rejected: number;
}

/**
 * 模型输出 → 候选问题。
 * 注意 DeepSeek 的 JSON 模式有个坑：输出无法识别为 json 时会返回"全是空格"的内容，
 * finish_reason 仍是 stop。所以空内容必须当成解析失败，而不是"没有发现问题"。
 */
export function parseLlmResponse(raw: string): ParsedBatch {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) {
    throw new LlmParseError("EMPTY_CONTENT", "模型返回了空白内容（JSON 模式下的已知坑）");
  }

  let json: unknown;
  try {
    json = JSON.parse(trimmed);
  } catch {
    throw new LlmParseError("INVALID_JSON", "模型输出不是合法 JSON", trimmed.slice(0, 200));
  }

  try {
    const { issues, rejected } = parseIssueBatch(json);
    return {
      rejected,
      candidates: issues.map((issue) => ({
        blockId: issue.block_id,
        category: issue.category as Category,
        severity: issue.severity as Severity,
        quote: issue.quote,
        reason: issue.reason,
        suggestion: issue.suggestion,
        confidence: issue.confidence ?? null,
      })),
    };
  } catch (err) {
    throw new LlmParseError(
      "SCHEMA_MISMATCH",
      err instanceof Error ? err.message : "模型输出结构不符合契约",
      trimmed.slice(0, 200),
    );
  }
}
