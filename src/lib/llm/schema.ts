import { z } from "zod";
import { CATEGORIES, SEVERITIES } from "../domain/constants";

/** 模型输出的运行时契约。任何不满足的字段都会让该条（或整批）被拒。 */

export const rawIssueSchema = z.object({
  block_id: z.string().regex(/^B\d{3}$/, "block_id 形如 B001"),
  category: z.enum(CATEGORIES),
  severity: z.enum(SEVERITIES),
  quote: z.string().min(4).max(200),
  reason: z.string().min(4).max(300),
  suggestion: z.string().min(4).max(300),
  confidence: z.number().min(0).max(1).nullish(),
});

export const llmResponseSchema = z.object({
  issues: z.array(rawIssueSchema).max(40),
});

export type RawLlmIssue = z.infer<typeof rawIssueSchema>;
export type LlmResponse = z.infer<typeof llmResponseSchema>;

/** 单条失败不应拖垮整批：逐条校验，只丢掉坏的 */
export function parseIssueBatch(input: unknown): {
  issues: RawLlmIssue[];
  rejected: number;
} {
  if (typeof input !== "object" || input === null) {
    throw new Error("模型输出不是对象");
  }
  const container = input as { issues?: unknown };
  if (!Array.isArray(container.issues)) {
    throw new Error("模型输出缺少 issues 数组");
  }

  const issues: RawLlmIssue[] = [];
  let rejected = 0;
  for (const item of container.issues) {
    const parsed = rawIssueSchema.safeParse(item);
    if (parsed.success) {
      issues.push(parsed.data);
    } else {
      rejected += 1;
    }
  }
  return { issues, rejected };
}
