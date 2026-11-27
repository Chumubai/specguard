import {
  MAX_ISSUES_PER_BLOCK,
  MAX_ISSUES_PER_REVIEW,
  type Category,
  type Severity,
} from "./constants";
import type { Block } from "./blocks";
import { locateQuote, normalize } from "./quote";

/**
 * 候选问题 → 可落库的问题。
 * 这一步只做「能不能被验证」的事：块存在、引用能定位、不重复、不超量。
 * 判断质量（该不该报）不是这里的职责 —— 那是 prompt 与评测的事。
 */

export interface CandidateIssue {
  blockId: string;
  category: Category;
  severity: Severity;
  quote: string;
  reason: string;
  suggestion: string;
  confidence: number | null;
}

export interface AcceptedIssue extends CandidateIssue {
  quoteNorm: string;
  quoteStart: number;
  quoteEnd: number;
}

export type DropReason =
  | "block_missing"
  | "quote_too_short"
  | "quote_not_found"
  | "duplicate"
  | "over_limit";

export interface DroppedIssue {
  candidate: CandidateIssue;
  reason: DropReason;
}

export interface AcceptResult {
  accepted: AcceptedIssue[];
  dropped: DroppedIssue[];
}

const SEVERITY_RANK: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
const MIN_QUOTE = 4;

export function acceptCandidates(
  candidates: CandidateIssue[],
  blocks: Block[],
): AcceptResult {
  const blockById = new Map(blocks.map((b) => [b.id, b]));
  const accepted: AcceptedIssue[] = [];
  const dropped: DroppedIssue[] = [];
  const seen = new Set<string>();

  for (const candidate of candidates) {
    const block = blockById.get(candidate.blockId);
    if (!block) {
      dropped.push({ candidate, reason: "block_missing" });
      continue;
    }

    if (normalize(candidate.quote).length < MIN_QUOTE) {
      dropped.push({ candidate, reason: "quote_too_short" });
      continue;
    }

    const located = locateQuote(block.text, candidate.quote);
    if (!located) {
      dropped.push({ candidate, reason: "quote_not_found" });
      continue;
    }

    const dedupeKey = `${candidate.blockId}|${candidate.category}|${located.quoteNorm}`;
    if (seen.has(dedupeKey)) {
      dropped.push({ candidate, reason: "duplicate" });
      continue;
    }
    seen.add(dedupeKey);

    accepted.push({
      ...candidate,
      quoteNorm: located.quoteNorm,
      quoteStart: located.start,
      quoteEnd: located.end,
    });
  }

  // 先按严重度、再按置信度排序，超量时截掉尾部 —— 保证"最多 20 条"时留下的是更该看的
  accepted.sort((a, b) => {
    const sev = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    if (sev !== 0) return sev;
    return (b.confidence ?? 0) - (a.confidence ?? 0);
  });

  const perBlock = new Map<string, number>();
  const limited: AcceptedIssue[] = [];
  for (const issue of accepted) {
    const used = perBlock.get(issue.blockId) ?? 0;
    if (used >= MAX_ISSUES_PER_BLOCK || limited.length >= MAX_ISSUES_PER_REVIEW) {
      dropped.push({ candidate: issue, reason: "over_limit" });
      continue;
    }
    perBlock.set(issue.blockId, used + 1);
    limited.push(issue);
  }

  return { accepted: limited, dropped };
}
