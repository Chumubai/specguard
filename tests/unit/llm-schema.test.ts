import { describe, expect, it } from "vitest";
import { llmResponseSchema, parseIssueBatch } from "../../src/lib/llm/schema";

function validIssue(overrides: Record<string, unknown> = {}) {
  return {
    block_id: "B001",
    category: "vague",
    severity: "high",
    quote: "尽快上线",
    reason: "没有时间上限",
    suggestion: "改成 30 秒内",
    confidence: 0.8,
    ...overrides,
  };
}

describe("模型输出契约", () => {
  it("合法输出通过，缺省 confidence 也可以", () => {
    const withConfidence = parseIssueBatch({ issues: [validIssue()] });
    expect(withConfidence.issues).toHaveLength(1);
    expect(withConfidence.rejected).toBe(0);

    const without = parseIssueBatch({ issues: [validIssue({ confidence: undefined })] });
    expect(without.issues).toHaveLength(1);
  });

  it("非法枚举 / 缺字段只丢单条，不拖垮整批", () => {
    const result = parseIssueBatch({
      issues: [
        validIssue(),
        validIssue({ category: "not-a-category" }),
        validIssue({ quote: "短" }),
        validIssue({ block_id: "001" }),
      ],
    });

    expect(result.issues).toHaveLength(1);
    expect(result.rejected).toBe(3);
  });

  it("顶层不是对象或缺少 issues 数组时抛错", () => {
    expect(() => parseIssueBatch(null)).toThrowError(/不是对象/);
    expect(() => parseIssueBatch({ items: [] })).toThrowError(/issues/);
  });

  it("超过 40 条被顶层 schema 拒绝（防止模型刷量）", () => {
    const issues = Array.from({ length: 41 }, (_, i) =>
      validIssue({ block_id: `B${String(i + 1).padStart(3, "0")}` }),
    );
    expect(() => llmResponseSchema.parse({ issues })).toThrowError();
    // 逐条解析只负责单条合法性，数量上限由顶层 schema 负责
    expect(parseIssueBatch({ issues }).issues).toHaveLength(41);
  });
});
