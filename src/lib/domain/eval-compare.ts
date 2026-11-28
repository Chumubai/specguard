/**
 * 评测回归对比：把本次指标与上一次 baseline 比。
 * 纯函数，方便单测；脚本只负责读文件、渲染表格。
 */

export interface EvalSummary {
  cases: number;
  successRate: number;
  recall: number;
  falsePositiveRate: number;
  quoteAccuracy: number;
  p95LatencyMs: number;
  avgLatencyMs: number;
  estimatedCostCny: number;
  expectedTotal: number;
  predictedTotal: number;
  matchedTotal: number;
}

export interface EvalBaseline {
  provider: string;
  savedAt: string;
  summary: EvalSummary;
}

export type BetterWhen = "higher" | "lower" | "none";
export type ValueFormat = "percent" | "ms" | "cny" | "count";

export interface CompareRow {
  key: keyof EvalSummary;
  label: string;
  baseline: number;
  current: number;
  delta: number;
  betterWhen: BetterWhen;
  format: ValueFormat;
}

const ROWS: Array<{
  key: keyof EvalSummary;
  label: string;
  betterWhen: BetterWhen;
  format: ValueFormat;
}> = [
  { key: "recall", label: "召回率", betterWhen: "higher", format: "percent" },
  { key: "falsePositiveRate", label: "误报率", betterWhen: "lower", format: "percent" },
  { key: "quoteAccuracy", label: "引用准确率", betterWhen: "higher", format: "percent" },
  { key: "successRate", label: "任务成功率", betterWhen: "higher", format: "percent" },
  { key: "p95LatencyMs", label: "P95 延迟", betterWhen: "lower", format: "ms" },
  { key: "estimatedCostCny", label: "估算成本", betterWhen: "lower", format: "cny" },
];

export function compareSummaries(
  baseline: EvalBaseline,
  current: { provider: string; summary: EvalSummary },
): { providerMatches: boolean; rows: CompareRow[] } {
  const rows = ROWS.map((row) => ({
    ...row,
    baseline: baseline.summary[row.key],
    current: current.summary[row.key],
    delta: current.summary[row.key] - baseline.summary[row.key],
  }));

  return { providerMatches: baseline.provider === current.provider, rows };
}

/** 1 = 变好，-1 = 变差，0 = 持平或该指标不区分方向 */
export function direction(row: CompareRow): 1 | -1 | 0 {
  if (row.betterWhen === "none" || row.delta === 0) return 0;
  const improved = row.betterWhen === "higher" ? row.delta > 0 : row.delta < 0;
  return improved ? 1 : -1;
}
