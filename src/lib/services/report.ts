import type { Issue, Review } from "../db/schema";
import { CATEGORY_LABELS, SEVERITY_LABELS, type Category, type Severity } from "../domain/constants";
import { splitBlocks } from "../domain/blocks";

const SEVERITY_ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
const CATEGORY_ORDER: Category[] = [
  "conflict",
  "missing_acceptance",
  "untestable",
  "vague",
  "missing_edge",
];

/** 导出：只汇总用户保留（accepted）的问题，忽略的一律不进报告 */
export function buildMarkdownReport(
  review: Review,
  issues: Issue[],
  generatedAt = Date.now(),
): string {
  const kept = issues
    .filter((i) => i.decision === "accepted")
    .sort((a, b) => {
      const cat = CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category);
      if (cat !== 0) return cat;
      const sev = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
      if (sev !== 0) return sev;
      return a.blockId.localeCompare(b.blockId);
    });

  const blocks = new Map(splitBlocks(review.sourceText).map((b) => [b.id, b.text]));
  const pending = issues.filter((i) => i.decision === "pending").length;
  const ignored = issues.filter((i) => i.decision === "ignored").length;

  const lines: string[] = [];
  lines.push(`# ${review.title}`);
  lines.push("");
  lines.push(`- 文档字数：${review.charCount}`);
  lines.push(`- 审阅完成：${formatTime(generatedAt)}`);
  lines.push(
    `- 问题统计：保留 ${kept.length} 条 / 待定 ${pending} 条 / 已忽略 ${ignored} 条`,
  );
  lines.push("");

  if (kept.length === 0) {
    lines.push("> 本次没有保留任何问题。");
    lines.push("");
    return lines.join("\n");
  }

  for (const category of CATEGORY_ORDER) {
    const group = kept.filter((i) => i.category === category);
    if (group.length === 0) continue;

    lines.push(`## ${CATEGORY_LABELS[category]}（${group.length}）`);
    lines.push("");

    for (const issue of group) {
      const blockText = blocks.get(issue.blockId) ?? "";
      lines.push(`### ${issue.blockId}｜${SEVERITY_LABELS[issue.severity]}风险`);
      lines.push("");
      lines.push(quoteBlock(issue.quote));
      lines.push("");
      lines.push(`- **问题**：${issue.reason}`);
      lines.push(`- **建议**：${issue.suggestion}`);
      if (issue.note?.trim()) {
        lines.push(`- **我的备注**：${issue.note.trim()}`);
      }
      if (!blockText.includes(issue.quote)) {
        // 导出时再校验一次：引用对不上就明确标出来，而不是悄悄输出
        lines.push(`- **注意**：引用未能在原文中定位，请人工复核`);
      }
      lines.push("");
    }
  }

  lines.push("---");
  lines.push("");
  lines.push("> 由 SpecGuard 生成。审阅结果为模型输出，需人工复核后使用。");
  lines.push("");

  return lines.join("\n");
}

function quoteBlock(quote: string): string {
  return quote
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
}

function formatTime(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
