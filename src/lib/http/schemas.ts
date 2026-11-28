import { z } from "zod";

/** 只校验"形状"；长度与业务规则在 service 层，以便返回更精确的错误码 */

export const createReviewBodySchema = z.object({
  title: z.string(),
  sourceText: z.string(),
});

export const updateIssueBodySchema = z.object({
  decision: z.enum(["pending", "accepted", "ignored"]).optional(),
  note: z.string().nullable().optional(),
});

export const llmSettingsBodySchema = z.object({
  preset: z.string(),
  model: z.string(),
  apiKey: z.string().nullable().optional(),
});

export function parseOrThrow<T>(schema: z.ZodType<T>, raw: unknown, code = "invalid_body"): T {
  const result = schema.safeParse(raw);
  if (!result.success) {
    const first = result.error.issues[0];
    const message = first
      ? `${first.path.join(".") || "参数"}: ${first.message}`
      : "请求体不合法";
    throw Object.assign(new Error(message), { __apiCode: code });
  }
  return result.data;
}
