import { describe, expect, it } from "vitest";
import type { Issue, Review } from "../../src/lib/db/schema";
import { buildMarkdownReport } from "../../src/lib/services/report";

const review = {
  id: "r1",
  userId: "u1",
  title: "活动配置需求",
  sourceText: "活动创建后应尽快生效。\n\n所有奖品必须同时支持线上和线下发放。",
  sourceHash: "hash",
  charCount: 30,
  status: "succeeded",
  createdAt: 0,
  updatedAt: 0,
} as Review;

function makeIssue(overrides: Partial<Issue>): Issue {
  return {
    id: crypto.randomUUID(),
    reviewId: "r1",
    jobId: "j1",
    blockId: "B001",
    quote: "活动创建后应尽快生效。",
    quoteNorm: "活动创建后应尽快生效。",
    quoteStart: 0,
    quoteEnd: 11,
    category: "vague",
    severity: "high",
    reason: "「尽快」没有时间上限",
    suggestion: "改为 30 秒内生效",
    confidence: 0.8,
    decision: "pending",
    note: null,
    createdAt: 0,
    decidedAt: null,
    ...overrides,
  };
}

describe("Markdown 报告", () => {
  it("只导出 accepted，忽略与待定都不进报告", () => {
    const accepted = makeIssue({
      quote: "活动创建后应尽快生效。",
      decision: "accepted",
      note: "产品确认改为 30 秒",
    });
    const ignored = makeIssue({
      quote: "所有奖品必须同时支持线上和线下发放。",
      category: "missing_edge",
      decision: "ignored",
    });
    const pending = makeIssue({
      quote: "所有奖品",
      category: "missing_acceptance",
      decision: "pending",
    });

    const md = buildMarkdownReport(review, [accepted, ignored, pending], 1_700_000_000_000);

    expect(md).toContain("活动创建后应尽快生效。");
    expect(md).toContain("产品确认改为 30 秒");
    expect(md).not.toContain("所有奖品必须同时支持线上和线下发放。");
    expect(md).toContain("保留 1 条 / 待定 1 条 / 已忽略 1 条");
  });

  it("没有保留项时也导出空报告，而不是报错或空白", () => {
    const md = buildMarkdownReport(review, [makeIssue({ decision: "ignored" })], 0);
    expect(md).toContain("本次没有保留任何问题");
    expect(md).toContain("# 活动配置需求");
  });

  it("按类别分组，同类内高危在前", () => {
    const low = makeIssue({ category: "vague", severity: "low", decision: "accepted" });
    const high = makeIssue({
      category: "vague",
      severity: "high",
      decision: "accepted",
      quote: "所有奖品必须同时支持线上和线下发放。",
      blockId: "B002",
    });

    const md = buildMarkdownReport(review, [low, high], 0);
    expect(md.indexOf("高风险")).toBeLessThan(md.indexOf("低风险"));
  });
});
