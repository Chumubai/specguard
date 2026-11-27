import { describe, expect, it } from "vitest";
import type { Block } from "../../src/lib/domain/blocks";
import { acceptCandidates, type CandidateIssue } from "../../src/lib/domain/validation";

const blocks: Block[] = [
  { id: "B001", index: 1, text: "系统应在用户提交后尽快给出结果，最多 30 秒。" },
  { id: "B002", index: 2, text: "所有奖品必须同时支持线上和线下发放。" },
];

function candidate(overrides: Partial<CandidateIssue> = {}): CandidateIssue {
  return {
    blockId: "B001",
    category: "vague",
    severity: "high",
    quote: "尽快给出结果",
    reason: "没有可观测的时间上限",
    suggestion: "改成 30 秒内返回",
    confidence: 0.8,
    ...overrides,
  };
}

describe("acceptCandidates", () => {
  it("能定位的引用被接受，并带上块内偏移", () => {
    const { accepted, dropped } = acceptCandidates([candidate()], blocks);

    expect(dropped).toHaveLength(0);
    expect(accepted).toHaveLength(1);
    expect(blocks[0].text.slice(accepted[0].quoteStart, accepted[0].quoteEnd)).toBe(
      "尽快给出结果",
    );
  });

  it("引用找不到时整条丢弃，并给出原因", () => {
    const { accepted, dropped } = acceptCandidates(
      [candidate({ quote: "原文里没有这句话" })],
      blocks,
    );

    expect(accepted).toHaveLength(0);
    expect(dropped[0].reason).toBe("quote_not_found");
  });

  it("块编号不存在时丢弃", () => {
    const { dropped } = acceptCandidates([candidate({ blockId: "B999" })], blocks);
    expect(dropped[0].reason).toBe("block_missing");
  });

  it("同块同类同引用只保留一条", () => {
    const { accepted, dropped } = acceptCandidates([candidate(), candidate()], blocks);
    expect(accepted).toHaveLength(1);
    expect(dropped[0].reason).toBe("duplicate");
  });

  it("每个块最多保留 3 条", () => {
    const text = "尽快上线。尽快验收。尽快发布。尽快复盘。";
    const block: Block = { id: "B001", index: 1, text };
    const candidates = ["尽快上线", "尽快验收", "尽快发布", "尽快复盘"].map((quote) =>
      candidate({ quote, blockId: "B001" }),
    );

    const { accepted, dropped } = acceptCandidates(candidates, [block]);
    expect(accepted).toHaveLength(3);
    expect(dropped.some((d) => d.reason === "over_limit")).toBe(true);
  });

  it("超量时优先保留高严重度", () => {
    const text = "尽快上线。尽快验收。尽快发布。尽快复盘。";
    const block: Block = { id: "B001", index: 1, text };
    const low = candidate({ quote: "尽快上线", severity: "low" });
    const high = ["尽快验收", "尽快发布", "尽快复盘"].map((quote) =>
      candidate({ quote, severity: "high" }),
    );

    const { accepted } = acceptCandidates([low, ...high], [block]);
    expect(accepted.every((i) => i.severity === "high")).toBe(true);
  });
});
