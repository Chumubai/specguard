import { describe, expect, it } from "vitest";
import {
  compareSummaries,
  direction,
  type EvalBaseline,
  type EvalSummary,
} from "../../src/lib/domain/eval-compare";

const base: EvalSummary = {
  cases: 5,
  successRate: 1,
  recall: 0.5,
  falsePositiveRate: 0.4,
  quoteAccuracy: 1,
  p95LatencyMs: 3_000,
  avgLatencyMs: 2_000,
  estimatedCostCny: 0.05,
  expectedTotal: 21,
  predictedTotal: 18,
  matchedTotal: 10,
};

function baseline(overrides: Partial<EvalSummary> = {}, provider = "deepseek:deepseek-flash"): EvalBaseline {
  return { provider, savedAt: "2026-01-01T00:00:00.000Z", summary: { ...base, ...overrides } };
}

describe("compareSummaries", () => {
  it("逐项给出 delta 与方向", () => {
    const { rows, providerMatches } = compareSummaries(baseline(), {
      provider: "deepseek:deepseek-flash",
      summary: { ...base, recall: 0.7, falsePositiveRate: 0.2, p95LatencyMs: 2_500 },
    });

    expect(providerMatches).toBe(true);

    const recall = rows.find((r) => r.key === "recall")!;
    expect(recall.delta).toBeCloseTo(0.2);
    expect(direction(recall)).toBe(1);

    const fp = rows.find((r) => r.key === "falsePositiveRate")!;
    expect(fp.delta).toBeCloseTo(-0.2);
    expect(direction(fp)).toBe(1); // 误报率下降是变好

    const p95 = rows.find((r) => r.key === "p95LatencyMs")!;
    expect(direction(p95)).toBe(1);
  });

  it("指标变差时方向为 -1", () => {
    const { rows } = compareSummaries(baseline(), {
      provider: "deepseek:deepseek-flash",
      summary: { ...base, recall: 0.3 },
    });
    expect(direction(rows.find((r) => r.key === "recall")!)).toBe(-1);
  });

  it("持平返回 0", () => {
    const { rows } = compareSummaries(baseline(), {
      provider: "deepseek:deepseek-flash",
      summary: { ...base },
    });
    for (const row of rows) expect(direction(row)).toBe(0);
  });

  it("provider 不一致时标记出来，但不阻止对比", () => {
    const { providerMatches, rows } = compareSummaries(baseline(), {
      provider: "fake:normal",
      summary: { ...base },
    });
    expect(providerMatches).toBe(false);
    expect(rows).toHaveLength(6);
  });
});
