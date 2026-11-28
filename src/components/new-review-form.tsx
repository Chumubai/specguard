"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Textarea } from "@/components/ui";
import { SAMPLE_DOC } from "@/lib/sample";

export function NewReviewForm() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const charCount = [...text].length;
  const tooLong = charCount > 30_000;

  function fillSample() {
    setTitle("示例：活动配置后台需求");
    setText(SAMPLE_DOC);
    setError(null);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);

    try {
      const created = await fetch("/api/reviews", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title, sourceText: text }),
      });
      const createdJson = (await created.json()) as {
        data?: { id: string };
        error?: { message?: string };
      };
      if (!created.ok || !createdJson.data) {
        throw new Error(createdJson.error?.message ?? "创建失败");
      }

      const reviewId = createdJson.data.id;

      // 建完立刻入队；即使这里失败，文档也已经保存，用户可在详情页重试
      const started = await fetch(`/api/reviews/${reviewId}/jobs`, { method: "POST" });
      if (!started.ok) {
        const json = (await started.json()) as { error?: { message?: string } };
        const message = json.error?.message ?? "已保存，但启动审阅失败，可在详情页重试";
        // 带上原因跳转：限流/密钥失效等失败要让人看到，而不是静默停在草稿页
        router.push(`/reviews/${reviewId}?notice=${encodeURIComponent(message)}`);
        return;
      }

      router.push(`/reviews/${reviewId}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "创建失败");
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor="title" className="text-sm font-medium text-stone-700">
          标题
        </label>
        <Input
          id="title"
          value={title}
          maxLength={80}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="例如：活动配置后台 v1 需求"
          required
        />
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor="source" className="text-sm font-medium text-stone-700">
            需求正文
          </label>
          <button
            type="button"
            onClick={fillSample}
            className="text-xs text-stone-500 underline underline-offset-2 hover:text-stone-800"
          >
            填充示例文档
          </button>
        </div>
        <Textarea
          id="source"
          rows={16}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="粘贴 Markdown 或纯文本。首版只收文本，PDF / Word 解析在路线图里。"
          required
        />
        <div className="flex items-center justify-between text-xs">
          <span className="text-stone-400">空行分段，段落会作为引用定位的单位</span>
          <span className={tooLong ? "text-red-600" : "text-stone-400"}>
            {charCount} / 30000 字
          </span>
        </div>
      </div>

      {error ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending || tooLong || !title.trim() || !text.trim()}>
          {pending ? "提交中…" : "开始审阅"}
        </Button>
        <span className="text-xs text-stone-400">
          提交后立即入队，worker 领取后会调用模型
        </span>
      </div>
    </form>
  );
}
