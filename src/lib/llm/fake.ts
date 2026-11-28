import type { Category, Severity } from "../domain/constants";
import type { Block } from "../domain/blocks";
import type { LlmProvider, LlmReviewRequest, LlmReviewResponse } from "./provider";

/**
 * 假 provider：没有 API Key 也能把整条链路跑通，测试也用它（不烧钱、不受网络影响）。
 * 判断规则是关键词级的，故意做得很粗糙 —— 它的用途是"产出可定位的候选问题"，
 * 不是替代真模型。
 */

export type FakeMode = "normal" | "invalid-json" | "bad-quote" | "empty";

interface FakeIssue {
  block_id: string;
  category: Category;
  severity: Severity;
  quote: string;
  reason: string;
  suggestion: string;
  confidence: number;
}

const VAGUE_WORDS = ["尽快", "及时", "适当", "若干", "稍后", "尽量", "等等"];
const SUBJECTIVE_WORDS = ["体验流畅", "界面美观", "友好", "易用", "高效", "稳定"];

export function createFakeProvider(opts: { mode?: FakeMode } = {}): LlmProvider {
  const mode = opts.mode ?? "normal";

  return {
    name: `fake:${mode}`,
    async review({ blocks }: LlmReviewRequest): Promise<LlmReviewResponse> {
      const startedAt = Date.now();

      if (mode === "invalid-json") {
        return { raw: "好的，我分析了一下：这份文档有一些问题。", latencyMs: 5 };
      }
      if (mode === "empty") {
        return { raw: '{"issues":[]}', latencyMs: 5 };
      }
      if (mode === "bad-quote") {
        const issues = badQuoteIssues(blocks);
        return { raw: JSON.stringify({ issues }), latencyMs: 5 };
      }

      const issues = detectIssues(blocks);
      return {
        raw: JSON.stringify({ issues }),
        latencyMs: Date.now() - startedAt,
        inputTokens: blocks.reduce((sum, b) => sum + b.text.length, 0),
        outputTokens: issues.length * 60,
      };
    },

    async ping() {
      return {
        ok: true,
        latencyMs: 1,
        message: `假 provider（${mode}）不会真的发起网络请求，仅用于离线验证`,
      };
    },
  };
}

function badQuoteIssues(blocks: Block[]): FakeIssue[] {
  const first = blocks[0];
  if (!first) return [];
  return [
    {
      block_id: first.id,
      category: "vague",
      severity: "high",
      quote: "这段引用在原文里根本不存在",
      reason: "故意构造的无效引用，用于测试丢弃逻辑",
      suggestion: "应当被系统丢弃，不进入界面",
      confidence: 0.9,
    },
  ];
}

function detectIssues(blocks: Block[]): FakeIssue[] {
  const issues: FakeIssue[] = [];

  for (const block of blocks) {
    for (const word of VAGUE_WORDS) {
      const hit = pickSentence(block.text, word);
      if (!hit) continue;
      issues.push({
        block_id: block.id,
        category: "vague",
        severity: "high",
        quote: hit,
        reason: `「${word}」无法确定范围或时间上限，评审时无法判断是否满足`,
        suggestion: `把「${word}」替换成可量化的条件，例如「30 秒内」「最多 3 条」`,
        confidence: 0.8,
      });
      break;
    }

    for (const word of SUBJECTIVE_WORDS) {
      const hit = pickSentence(block.text, word);
      if (!hit) continue;
      issues.push({
        block_id: block.id,
        category: "untestable",
        severity: "medium",
        quote: hit,
        reason: `「${word}」依赖主观判断，无法设计稳定的测试用例`,
        suggestion: "改成可观测的行为或指标，例如「首屏 1 秒内可见」",
        confidence: 0.72,
      });
      break;
    }

    if (/支持|实现|提供/.test(block.text) && !/\d|秒|分钟|条|次|以内|以上|测试|验收/.test(block.text)) {
      const hit = pickSentence(block.text, "支持") ?? pickSentence(block.text, "实现") ?? pickSentence(block.text, "提供");
      if (hit) {
        issues.push({
          block_id: block.id,
          category: "missing_acceptance",
          severity: "medium",
          quote: hit,
          reason: "只描述了能力，没有可验证的完成条件",
          suggestion: "补充至少一条可观察、可测试的验收条件",
          confidence: 0.65,
        });
      }
    }

    if (/所有|全部|任意/.test(block.text) && !/除|失败|异常|为空|无数据/.test(block.text)) {
      const hit = pickSentence(block.text, "所有") ?? pickSentence(block.text, "全部") ?? pickSentence(block.text, "任意");
      if (hit) {
        issues.push({
          block_id: block.id,
          category: "missing_edge",
          severity: "low",
          quote: hit,
          reason: "覆盖所有对象的表述没有说明异常与空数据时如何处理",
          suggestion: "补充一个最关键的边界场景，例如「列表为空时显示引导页」",
          confidence: 0.6,
        });
      }
    }
  }

  return issues.slice(0, 20);
}

/** 取包含关键词的那一句，并保证是原文中真实存在的连续片段 */
function pickSentence(text: string, keyword: string): string | null {
  const at = text.indexOf(keyword);
  if (at < 0) return null;

  const boundaries = /[。！？；\n]/;
  let start = at;
  while (start > 0 && !boundaries.test(text[start - 1] ?? "")) start -= 1;
  let end = at + keyword.length;
  while (end < text.length && !boundaries.test(text[end] ?? "")) end += 1;
  if (end < text.length) end += 1;

  let sentence = text.slice(start, end).trim();
  if (sentence.length < 4) {
    // 太短就扩成关键词前后各 10 字，仍然保证连续
    const from = Math.max(0, at - 10);
    const to = Math.min(text.length, at + keyword.length + 10);
    sentence = text.slice(from, to).trim();
  }
  if (sentence.length > 200) {
    const from = Math.max(0, at - 40);
    sentence = text.slice(from, from + 200).trim();
  }
  return sentence.length >= 4 ? sentence : null;
}
