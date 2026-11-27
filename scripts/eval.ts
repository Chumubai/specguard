/**
 * 评测脚本。
 * 跑的是和线上完全相同的链路：切块 → provider → JSON 校验 → 引用定位 → 去重。
 * 差别只在 provider：--fake 用假实现验证脚本本身，默认真实模型。
 *
 * 用法：
 *   pnpm eval          # 真实模型（需要 DEEPSEEK_API_KEY）
 *   pnpm eval:fake     # 不用网络，验证脚本与指标计算
 */
import fs from "node:fs";
import path from "node:path";
import { splitBlocks } from "../src/lib/domain/blocks";
import { normalize } from "../src/lib/domain/quote";
import { acceptCandidates } from "../src/lib/domain/validation";
import type { Category } from "../src/lib/domain/constants";
import { loadEnvFiles } from "../src/lib/env";
import { createProviderFromEnv } from "../src/lib/llm";
import { createFakeProvider } from "../src/lib/llm/fake";
import { parseLlmResponse } from "../src/lib/llm/parse";
import type { LlmProvider } from "../src/lib/llm/provider";

interface ExpectedItem {
  category: Category;
  quote: string;
  note?: string;
}

interface ExpectedCase {
  caseId: string;
  expected: ExpectedItem[];
}

interface CaseResult {
  caseId: string;
  expected: number;
  predicted: number;
  matched: number;
  recall: number;
  falsePositiveRate: number;
  quoteAccuracy: number;
  latencyMs: number;
  success: boolean;
  error?: string;
  inputTokens: number;
  outputTokens: number;
}

const CASES_DIR = path.join(process.cwd(), "data", "eval", "cases");
const EXPECTED_DIR = path.join(process.cwd(), "data", "eval", "expected");
const REPORTS_DIR = path.join(process.cwd(), "reports");

async function main() {
  loadEnvFiles();
  const useFake = process.argv.includes("--fake");
  const provider: LlmProvider = useFake ? createFakeProvider() : createProviderFromEnv();

  console.log(`[eval] provider = ${provider.name}`);
  if (useFake) {
    console.log("[eval] 假 provider 只验证脚本与指标计算，分数不代表模型能力");
  }

  const caseFiles = fs
    .readdirSync(CASES_DIR)
    .filter((f) => f.endsWith(".md"))
    .sort();

  if (caseFiles.length === 0) {
    throw new Error(`没有找到评测样本：${CASES_DIR}`);
  }

  const results: CaseResult[] = [];

  for (const file of caseFiles) {
    const caseId = file.slice(0, 2);
    const sourceText = fs.readFileSync(path.join(CASES_DIR, file), "utf8");
    const expected = loadExpected(caseId);

    try {
      const result = await runCase({ caseId, sourceText, expected, provider });
      results.push(result);
      console.log(
        `[eval] ${caseId} 召回 ${pct(result.recall)} 误报 ${pct(result.falsePositiveRate)} 引用 ${pct(result.quoteAccuracy)} 延迟 ${result.latencyMs}ms`,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[eval] ${caseId} 失败：${message}`);
      results.push({
        caseId,
        expected: expected.expected.length,
        predicted: 0,
        matched: 0,
        recall: 0,
        falsePositiveRate: 0,
        quoteAccuracy: 0,
        latencyMs: 0,
        success: false,
        error: message,
        inputTokens: 0,
        outputTokens: 0,
      });
    }
  }

  const summary = summarize(results);
  const report = renderReport(provider.name, useFake, results, summary);

  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const mdPath = path.join(REPORTS_DIR, `eval-${stamp}.md`);
  fs.writeFileSync(mdPath, report, "utf8");
  fs.writeFileSync(mdPath.replace(/\.md$/, ".json"), JSON.stringify({ provider: provider.name, summary, results }, null, 2), "utf8");

  console.log(report);
  console.log(`[eval] 报告已写入 ${mdPath}`);
  console.log("[eval] 把这张表（连同样本量与局限）粘进 README，不要只贴单个百分比");
}

function loadExpected(caseId: string): ExpectedCase {
  const file = path.join(EXPECTED_DIR, `${caseId}.json`);
  if (!fs.existsSync(file)) {
    throw new Error(`缺少标注文件：${file}`);
  }
  return JSON.parse(fs.readFileSync(file, "utf8")) as ExpectedCase;
}

async function runCase(input: {
  caseId: string;
  sourceText: string;
  expected: ExpectedCase;
  provider: LlmProvider;
}): Promise<CaseResult> {
  const blocks = splitBlocks(input.sourceText);
  const response = await input.provider.review({ blocks });
  const parsed = parseLlmResponse(response.raw);
  const { accepted, dropped } = acceptCandidates(parsed.candidates, blocks);

  const quoteDropped = dropped.filter((d) =>
    ["block_missing", "quote_not_found", "quote_too_short"].includes(d.reason),
  ).length;
  const quoteAccuracy =
    accepted.length + quoteDropped === 0
      ? 1
      : accepted.length / (accepted.length + quoteDropped);

  const used = new Set<number>();
  let matched = 0;
  for (const item of input.expected.expected) {
    const index = accepted.findIndex((candidate, i) => {
      if (used.has(i)) return false;
      if (candidate.category !== item.category) return false;
      return jaccard(bigrams(candidate.quote), bigrams(item.quote)) >= 0.5;
    });
    if (index >= 0) {
      used.add(index);
      matched += 1;
    }
  }

  return {
    caseId: input.caseId,
    expected: input.expected.expected.length,
    predicted: accepted.length,
    matched,
    recall: ratio(matched, input.expected.expected.length),
    falsePositiveRate: ratio(accepted.length - matched, accepted.length),
    quoteAccuracy,
    latencyMs: response.latencyMs,
    success: true,
    inputTokens: response.inputTokens ?? 0,
    outputTokens: response.outputTokens ?? 0,
  };
}

function summarize(results: CaseResult[]) {
  const success = results.filter((r) => r.success);
  const expectedTotal = sum(results.map((r) => r.expected));
  const predictedTotal = sum(results.map((r) => r.predicted));
  const matchedTotal = sum(results.map((r) => r.matched));
  const latencies = success.map((r) => r.latencyMs).sort((a, b) => a - b);
  const inputTokens = sum(results.map((r) => r.inputTokens));
  const outputTokens = sum(results.map((r) => r.outputTokens));

  // deepseek-flash 峰值价：输入 $0.30/M，输出 $1.20/M；按 7.2 换算成人民币
  const costCny = ((inputTokens * 0.3 + outputTokens * 1.2) / 1_000_000) * 7.2;

  return {
    cases: results.length,
    successRate: ratio(success.length, results.length),
    recall: ratio(matchedTotal, expectedTotal),
    falsePositiveRate: ratio(predictedTotal - matchedTotal, predictedTotal),
    quoteAccuracy: success.length
      ? sum(success.map((r) => r.quoteAccuracy)) / success.length
      : 0,
    p95LatencyMs: percentile(latencies, 0.95),
    avgLatencyMs: latencies.length ? Math.round(sum(latencies) / latencies.length) : 0,
    estimatedCostCny: Number(costCny.toFixed(4)),
    expectedTotal,
    predictedTotal,
    matchedTotal,
  };
}

function renderReport(
  providerName: string,
  useFake: boolean,
  results: CaseResult[],
  summary: ReturnType<typeof summarize>,
): string {
  const lines: string[] = [];
  lines.push("# SpecGuard 评测报告");
  lines.push("");
  lines.push(`- 时间：${new Date().toISOString()}`);
  lines.push(`- provider：${providerName}${useFake ? "（假实现，仅验证脚本）" : ""}`);
  lines.push(`- 样本：${results.length} 份自建需求文档，人工标注 ${summary.expectedTotal} 条`);
  lines.push("");
  lines.push("| 用例 | 标注 | 返回 | 命中 | 召回率 | 误报率 | 引用准确率 | 延迟(ms) |");
  lines.push("| --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const r of results) {
    lines.push(
      `| ${r.caseId} | ${r.expected} | ${r.predicted} | ${r.matched} | ${pct(r.recall)} | ${pct(r.falsePositiveRate)} | ${pct(r.quoteAccuracy)} | ${r.latencyMs} |`,
    );
  }
  lines.push(
    `| **合计** | ${summary.expectedTotal} | ${summary.predictedTotal} | ${summary.matchedTotal} | ${pct(summary.recall)} | ${pct(summary.falsePositiveRate)} | ${pct(summary.quoteAccuracy)} | P95 ${summary.p95LatencyMs} |`,
  );
  lines.push("");
  lines.push("## 其他指标");
  lines.push("");
  lines.push(`- 任务成功率：${pct(summary.successRate)}（${results.length} 次运行）`);
  lines.push(`- 平均延迟：${summary.avgLatencyMs} ms；P95：${summary.p95LatencyMs} ms`);
  lines.push(`- 估算成本：约 ¥${summary.estimatedCostCny}（按 deepseek-flash 峰值价折算）`);
  lines.push("");
  lines.push("## 局限");
  lines.push("");
  lines.push(
    "- 样本量小（5 份、约 20 条标注），指标只适合做版本间回归对比，不能外推为模型能力结论。",
  );
  lines.push("- 标注由单人完成，没有第三方复核；匹配规则是「类别相同 + 引用字符二元组 Jaccard ≥ 0.5」。");
  lines.push("- 引用准确率应恒为 100%：展示到界面的每条问题都必须能定位回原文，低于是 bug 而不是模型问题。");
  lines.push("");

  return lines.join("\n");
}

function bigrams(text: string): Set<string> {
  const normalized = normalize(text);
  const set = new Set<string>();
  for (let i = 0; i < normalized.length - 1; i++) {
    set.add(normalized.slice(i, i + 2));
  }
  return set;
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const item of a) if (b.has(item)) intersection += 1;
  return intersection / (a.size + b.size - intersection);
}

function sum(values: number[]): number {
  return values.reduce((acc, v) => acc + v, 0);
}

function ratio(part: number, total: number): number {
  return total === 0 ? 0 : part / total;
}

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1);
  return sorted[Math.max(0, index)];
}

main().catch((err) => {
  console.error("[eval] failed:", err);
  process.exit(1);
});
