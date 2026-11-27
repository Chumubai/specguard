import type { Block } from "@/lib/domain/blocks";
import { cn } from "@/lib/utils";

export interface Highlight {
  blockId: string;
  start: number;
  end: number;
}

interface SourceTextProps {
  blocks: Block[];
  highlights: Highlight[];
  activeBlockId?: string | null;
}

/** 原文展示：块内按引用区间高亮。区间来自服务端定位结果，前端不重新算。 */
export function SourceText({ blocks, highlights, activeBlockId }: SourceTextProps) {
  return (
    <div className="space-y-2">
      {blocks.map((block) => {
        const ranges = mergeRanges(
          highlights
            .filter((h) => h.blockId === block.id)
            .map((h) => ({ start: h.start, end: h.end })),
        );

        return (
          <div
            key={block.id}
            id={`block-${block.id}`}
            className={cn(
              "scroll-mt-24 rounded-md border border-transparent px-3 py-2 transition-colors",
              activeBlockId === block.id
                ? "border-amber-300 bg-amber-50/60"
                : "hover:bg-stone-50",
            )}
          >
            <div className="mb-1 font-mono text-[11px] text-stone-400">{block.id}</div>
            <p className="whitespace-pre-wrap text-sm leading-7 text-stone-800">
              {renderWithMarks(block.text, ranges)}
            </p>
          </div>
        );
      })}
    </div>
  );
}

interface Range {
  start: number;
  end: number;
}

function mergeRanges(ranges: Range[]): Range[] {
  if (ranges.length === 0) return [];
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  const merged: Range[] = [sorted[0]];

  for (const range of sorted.slice(1)) {
    const last = merged[merged.length - 1];
    if (range.start <= last.end) {
      last.end = Math.max(last.end, range.end);
    } else {
      merged.push({ ...range });
    }
  }
  return merged;
}

function renderWithMarks(text: string, ranges: Range[]) {
  if (ranges.length === 0) return text;

  const parts: Array<string | { mark: string; key: number }> = [];
  let cursor = 0;

  ranges.forEach((range, index) => {
    const start = Math.max(0, Math.min(range.start, text.length));
    const end = Math.max(start, Math.min(range.end, text.length));

    if (start > cursor) parts.push(text.slice(cursor, start));
    if (end > start) {
      parts.push({ mark: text.slice(start, end), key: index });
    }
    cursor = Math.max(cursor, end);
  });

  if (cursor < text.length) parts.push(text.slice(cursor));

  return parts.map((part, index) =>
    typeof part === "string" ? (
      <span key={`t-${index}`}>{part}</span>
    ) : (
      <mark key={`m-${part.key}`} className="quote-mark">
        {part.mark}
      </mark>
    ),
  );
}
