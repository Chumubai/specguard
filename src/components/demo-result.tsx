import { SourceText } from "@/components/source-text";
import { Badge, Card } from "@/components/ui";
import { CATEGORY_LABELS, SEVERITY_LABELS } from "@/lib/domain/constants";
import type { ReviewDetailDTO } from "@/lib/dto";

/** 示例页：只读，不需要登录，所有按钮都是展示性的 */
export function DemoResult({ detail }: { detail: ReviewDetailDTO }) {
  const { review, issues, blocks } = detail;

  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold tracking-tight">{review.title}</h1>
          <Badge tone="green">示例结果</Badge>
          <Badge>只读</Badge>
        </div>
        <p className="text-xs text-stone-500">
          {review.charCount} 字 · 由假 provider 生成，用于演示数据结构与引用定位；不是模型效果展示
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="space-y-3">
          <h2 className="text-sm font-medium text-stone-700">问题清单（{issues.length} 条）</h2>
          <ul className="space-y-3">
            {issues.map((issue) => (
              <Card key={issue.id} className="space-y-2 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    tone={
                      issue.severity === "high"
                        ? "red"
                        : issue.severity === "medium"
                          ? "amber"
                          : "neutral"
                    }
                  >
                    {SEVERITY_LABELS[issue.severity]}风险
                  </Badge>
                  <span className="text-xs font-medium text-stone-600">
                    {CATEGORY_LABELS[issue.category]}
                  </span>
                  <span className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[11px] text-stone-500">
                    {issue.blockId}
                  </span>
                </div>
                <blockquote className="border-l-2 border-amber-300 bg-amber-50/50 py-1 pl-2.5 text-sm leading-6 text-stone-700">
                  {issue.quote}
                </blockquote>
                <p className="text-sm text-stone-700">
                  <span className="text-stone-400">问题：</span>
                  {issue.reason}
                </p>
                <p className="text-sm text-stone-700">
                  <span className="text-stone-400">建议：</span>
                  {issue.suggestion}
                </p>
              </Card>
            ))}
          </ul>
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-medium text-stone-700">原文</h2>
          <Card className="max-h-[70vh] overflow-auto p-2">
            <SourceText
              blocks={blocks}
              highlights={issues.map((i) => ({
                blockId: i.blockId,
                start: i.quoteStart,
                end: i.quoteEnd,
              }))}
            />
          </Card>
        </section>
      </div>
    </div>
  );
}
