"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SourceText } from "@/components/source-text";
import { StatusBadge } from "@/components/status-badge";
import { Badge, Button, Card, Textarea } from "@/components/ui";
import {
  CATEGORY_LABELS,
  JOB_ERROR_LABELS,
  SEVERITY_LABELS,
  type Category,
  type Decision,
  type JobErrorCode,
  type Severity,
} from "@/lib/domain/constants";
import type { IssueDTO, ReviewDetailDTO } from "@/lib/dto";
import { cn, formatDateTime } from "@/lib/utils";

const SEVERITY_TONE: Record<Severity, "red" | "amber" | "neutral"> = {
  high: "red",
  medium: "amber",
  low: "neutral",
};

export function ReviewDetail({
  initial,
  initialNotice = null,
}: {
  initial: ReviewDetailDTO;
  initialNotice?: string | null;
}) {
  const router = useRouter();
  const [detail, setDetail] = useState<ReviewDetailDTO>(initial);
  const [error, setError] = useState<string | null>(initialNotice);
  const [pending, setPending] = useState<string | null>(null);
  const [savingIssue, setSavingIssue] = useState<string | null>(null);
  const [activeBlock, setActiveBlock] = useState<string | null>(null);
  const [noteOpen, setNoteOpen] = useState<Record<string, boolean>>({});
  const [noteDraft, setNoteDraft] = useState<Record<string, string>>(() =>
    Object.fromEntries(initial.issues.map((i) => [i.id, i.note ?? ""])),
  );
  const [now, setNow] = useState(() => Date.now());

  const { review, job, issues, blocks, queuePosition } = detail;
  const status = review.status;
  const inProgress = status === "queued" || status === "running";

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/reviews/${review.id}`, { cache: "no-store" });
    const json = (await res.json()) as {
      data?: {
        review: ReviewDetailDTO["review"];
        job: ReviewDetailDTO["job"];
        issues: IssueDTO[];
        blocks: ReviewDetailDTO["blocks"];
        queuePosition: number | null;
      };
      error?: { message?: string };
    };
    if (!res.ok || !json.data) {
      throw new Error(json.error?.message ?? "刷新状态失败");
    }
    setDetail({
      review: json.data.review,
      job: json.data.job,
      issues: json.data.issues,
      blocks: json.data.blocks,
      queuePosition: json.data.queuePosition ?? null,
    });
  }, [review.id]);

  // 轮询只在任务进行中开，到终态立刻停 —— 不做无意义的定时请求
  useEffect(() => {
    if (!inProgress) return;
    const timer = setInterval(() => {
      refresh().catch(() => {
        /* 单次轮询失败不打断界面，下一次会重试 */
      });
    }, 2000);
    return () => clearInterval(timer);
  }, [inProgress, refresh]);

  useEffect(() => {
    if (status !== "running") return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [status]);

  const counts = useMemo(() => {
    const accepted = issues.filter((i) => i.decision === "accepted").length;
    const ignored = issues.filter((i) => i.decision === "ignored").length;
    const pendingCount = issues.filter((i) => i.decision === "pending").length;
    return { accepted, ignored, pending: pendingCount };
  }, [issues]);

  const highlights = useMemo(
    () => issues.map((i) => ({ blockId: i.blockId, start: i.quoteStart, end: i.quoteEnd })),
    [issues],
  );

  async function startReview() {
    setPending("start");
    setError(null);
    try {
      const res = await fetch(`/api/reviews/${review.id}/jobs`, { method: "POST" });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) throw new Error(json.error?.message ?? "启动失败");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "启动失败");
    } finally {
      setPending(null);
    }
  }

  async function decide(issueId: string, decision: Decision) {
    setError(null);
    setSavingIssue(issueId);
    const previous = detail.issues;
    setDetail((prev) => ({
      ...prev,
      issues: prev.issues.map((i) => (i.id === issueId ? { ...i, decision } : i)),
    }));

    try {
      const res = await fetch(`/api/issues/${issueId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      if (!res.ok) {
        const json = (await res.json()) as { error?: { message?: string } };
        throw new Error(json.error?.message ?? "保存失败");
      }
    } catch (err) {
      setDetail((prev) => ({ ...prev, issues: previous }));
      setError(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSavingIssue(null);
    }
  }

  async function saveNote(issueId: string) {
    setPending(`note-${issueId}`);
    setError(null);
    try {
      const res = await fetch(`/api/issues/${issueId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ note: noteDraft[issueId] ?? "" }),
      });
      const json = (await res.json()) as {
        data?: { note: string | null };
        error?: { message?: string };
      };
      if (!res.ok) throw new Error(json.error?.message ?? "备注保存失败");
      setDetail((prev) => ({
        ...prev,
        issues: prev.issues.map((i) =>
          i.id === issueId ? { ...i, note: json.data?.note ?? null } : i,
        ),
      }));
      setNoteOpen((prev) => ({ ...prev, [issueId]: false }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "备注保存失败");
    } finally {
      setPending(null);
    }
  }

  async function removeReview() {
    if (!window.confirm("删除后不可恢复，确定删除这份审阅？")) return;
    setPending("delete");
    try {
      const res = await fetch(`/api/reviews/${review.id}`, { method: "DELETE" });
      if (!res.ok) {
        const json = (await res.json()) as { error?: { message?: string } };
        throw new Error(json.error?.message ?? "删除失败");
      }
      router.push("/reviews");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除失败");
      setPending(null);
    }
  }

  function jumpToBlock(blockId: string) {
    setActiveBlock(blockId);
    const el = document.getElementById(`block-${blockId}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    el?.classList.add("block-flash");
    setTimeout(() => {
      el?.classList.remove("block-flash");
      setActiveBlock((current) => (current === blockId ? null : current));
    }, 1600);
  }

  const elapsedMs =
    job?.startedAt && !job.finishedAt
      ? now - job.startedAt
      : job?.startedAt && job.finishedAt
        ? job.finishedAt - job.startedAt
        : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">{review.title}</h1>
            <StatusBadge status={status} />
          </div>
          <p className="text-xs text-stone-500">
            {review.charCount} 字 · 创建于 {formatDateTime(review.createdAt)}
            {job ? ` · 第 ${job.runNo} 次运行 · ${job.model}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/api/reviews/${review.id}/export`}
            className={cn(
              "inline-flex h-9 items-center rounded-md border border-stone-300 bg-white px-3 text-sm text-stone-800 hover:bg-stone-50",
              counts.accepted === 0 && "pointer-events-none opacity-50",
            )}
            title={counts.accepted === 0 ? "先保留至少一条问题再导出" : "导出 Markdown"}
          >
            导出报告
          </a>
          <Button
            variant="ghost"
            size="sm"
            onClick={removeReview}
            disabled={pending === "delete" || inProgress}
          >
            删除
          </Button>
        </div>
      </div>

      {error ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <StatusPanel
        status={status}
        job={job}
        queuePosition={queuePosition}
        elapsedMs={elapsedMs}
        pending={pending === "start"}
        onStart={startReview}
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="space-y-3">
          <header className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-stone-700">问题清单</h2>
            <p className="text-xs text-stone-500">
              保留 {counts.accepted} · 待定 {counts.pending} · 忽略 {counts.ignored}
            </p>
          </header>

          {issues.length === 0 ? (
            <EmptyIssues status={status} />
          ) : (
            <ul className="space-y-3">
              {issues.map((issue) => (
                <li key={issue.id}>
                  <IssueCard
                    issue={issue}
                    saving={savingIssue === issue.id}
                    noteOpen={Boolean(noteOpen[issue.id])}
                    noteDraft={noteDraft[issue.id] ?? ""}
                    pendingNote={pending === `note-${issue.id}`}
                    onJump={() => jumpToBlock(issue.blockId)}
                    onDecide={(decision) => decide(issue.id, decision)}
                    onToggleNote={() =>
                      setNoteOpen((prev) => ({ ...prev, [issue.id]: !prev[issue.id] }))
                    }
                    onNoteChange={(value) =>
                      setNoteDraft((prev) => ({ ...prev, [issue.id]: value }))
                    }
                    onSaveNote={() => saveNote(issue.id)}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-3">
          <header className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-stone-700">原文</h2>
            <p className="text-xs text-stone-500">点击问题卡片可定位</p>
          </header>
          <Card className="max-h-[70vh] overflow-auto p-2">
            <SourceText blocks={blocks} highlights={highlights} activeBlockId={activeBlock} />
          </Card>
        </section>
      </div>
    </div>
  );
}

function StatusPanel({
  status,
  job,
  queuePosition,
  elapsedMs,
  pending,
  onStart,
}: {
  status: ReviewDTOStatus;
  job: ReviewDetailDTO["job"];
  queuePosition: number | null;
  elapsedMs: number;
  pending: boolean;
  onStart: () => void;
}) {
  if (status === "draft") {
    return (
      <Card className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <p className="text-sm text-stone-600">文档已保存，还没有开始审阅。</p>
        <Button size="sm" onClick={onStart} disabled={pending}>
          {pending ? "启动中…" : "开始审阅"}
        </Button>
      </Card>
    );
  }

  if (status === "queued") {
    return (
      <Card className="flex flex-wrap items-center gap-3 px-4 py-3">
        <span className="h-2 w-2 animate-pulse rounded-full bg-amber-500" />
        <p className="text-sm text-stone-600">
          已排队，当前第 {queuePosition ?? 1} 位，等待 worker 领取…
        </p>
        <p className="text-xs text-stone-400">页面会自动刷新</p>
      </Card>
    );
  }

  if (status === "running") {
    return (
      <Card className="flex flex-wrap items-center gap-3 px-4 py-3">
        <span className="h-2 w-2 animate-pulse rounded-full bg-sky-500" />
        <p className="text-sm text-stone-600">
          模型审阅中，已运行 {(elapsedMs / 1000).toFixed(0)} 秒
          {job && job.attempts > 1 ? `（第 ${job.attempts} 次尝试）` : ""}
        </p>
        <p className="text-xs text-stone-400">页面会自动刷新</p>
      </Card>
    );
  }

  if (status === "failed") {
    const code = (job?.errorCode ?? "internal") as JobErrorCode;
    const label = JOB_ERROR_LABELS[code] ?? "未知错误";
    return (
      <Card className="space-y-2 border-red-200 bg-red-50 px-4 py-3">
        <p className="text-sm font-medium text-red-800">审阅失败：{label}</p>
        {job?.errorMessage ? (
          <p className="text-xs text-red-700/80">{job.errorMessage}</p>
        ) : null}
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" onClick={onStart} disabled={pending}>
            {pending ? "重试中…" : "重新审阅"}
          </Button>
          <span className="text-xs text-red-700/70">
            文档内容已保留，重试不需要重新粘贴
          </span>
          {["llm_auth", "llm_billing", "llm_config"].includes(code) ? (
            <Link
              href="/settings"
              className="text-xs font-medium text-red-800 underline underline-offset-2"
            >
              去设置模型密钥 →
            </Link>
          ) : null}
        </div>
      </Card>
    );
  }

  return (
    <Card className="flex flex-wrap items-center gap-3 border-emerald-200 bg-emerald-50 px-4 py-3">
      <p className="text-sm text-emerald-800">
        审阅完成，用时 {formatElapsed(elapsedMs)} 秒
        {job ? `，尝试 ${job.attempts} 次` : ""}
      </p>
      <Button size="sm" variant="secondary" onClick={onStart} disabled={pending}>
        {pending ? "重跑中…" : "重新审阅"}
      </Button>
    </Card>
  );
}

type ReviewDTOStatus = ReviewDetailDTO["review"]["status"];

/** 假 provider 是毫秒级完成的，显示 "0.0 秒" 会让人以为是 bug */
function formatElapsed(ms: number): string {
  if (ms < 100) return "不到 0.1";
  return (ms / 1000).toFixed(1);
}

function EmptyIssues({ status }: { status: ReviewDTOStatus }) {
  if (status === "draft") {
    return (
      <Card className="px-4 py-8 text-center text-sm text-stone-500">
        点上面的「开始审阅」生成问题清单。
      </Card>
    );
  }
  if (status === "succeeded") {
    return (
      <Card className="space-y-1 px-4 py-8 text-center">
        <p className="text-sm font-medium text-stone-700">这次没有发现问题</p>
        <p className="text-xs text-stone-500">
          这是模型的判断，不等于文档没问题；可以重新审阅或人工复核。
        </p>
      </Card>
    );
  }
  return (
    <Card className="px-4 py-8 text-center text-sm text-stone-500">
      {status === "running" || status === "queued"
        ? "审阅完成后这里会显示问题清单。"
        : "没有可展示的结果。"}
    </Card>
  );
}

function IssueCard({
  issue,
  saving,
  noteOpen,
  noteDraft,
  pendingNote,
  onJump,
  onDecide,
  onToggleNote,
  onNoteChange,
  onSaveNote,
}: {
  issue: IssueDTO;
  saving: boolean;
  noteOpen: boolean;
  noteDraft: string;
  pendingNote: boolean;
  onJump: () => void;
  onDecide: (decision: Decision) => void;
  onToggleNote: () => void;
  onNoteChange: (value: string) => void;
  onSaveNote: () => void;
}) {
  const category = CATEGORY_LABELS[issue.category as Category];
  const ignored = issue.decision === "ignored";

  return (
    <Card
      data-testid="issue-card"
      className={cn(
        "space-y-2.5 p-4 transition-opacity",
        ignored && "opacity-55",
        issue.decision === "accepted" && "border-emerald-300",
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={SEVERITY_TONE[issue.severity]}>{SEVERITY_LABELS[issue.severity]}风险</Badge>
        <span className="text-xs font-medium text-stone-600">{category}</span>
        <button
          type="button"
          onClick={onJump}
          className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[11px] text-stone-500 hover:bg-stone-200"
        >
          {issue.blockId}
        </button>
        {issue.decision === "accepted" ? <Badge tone="green">已保留</Badge> : null}
        {ignored ? <Badge>已忽略</Badge> : null}
      </div>

      <blockquote className="border-l-2 border-amber-300 bg-amber-50/50 py-1 pl-2.5 text-sm leading-6 text-stone-700">
        {issue.quote}
      </blockquote>

      <div className="space-y-1 text-sm">
        <p className="text-stone-700">
          <span className="text-stone-400">问题：</span>
          {issue.reason}
        </p>
        <p className="text-stone-700">
          <span className="text-stone-400">建议：</span>
          {issue.suggestion}
        </p>
      </div>

      {issue.note ? (
        <p className="rounded bg-stone-50 px-2 py-1 text-xs text-stone-600">
          备注：{issue.note}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button
          size="sm"
          variant={issue.decision === "accepted" ? "primary" : "secondary"}
          onClick={() => onDecide("accepted")}
          disabled={saving}
        >
          {saving ? "保存中…" : "保留"}
        </Button>
        <Button
          size="sm"
          variant={ignored ? "danger" : "secondary"}
          onClick={() => onDecide("ignored")}
          disabled={saving}
        >
          忽略
        </Button>
        <Button size="sm" variant="ghost" onClick={onToggleNote} disabled={saving}>
          {noteOpen ? "收起备注" : issue.note ? "改备注" : "加备注"}
        </Button>
      </div>

      {noteOpen ? (
        <div className="space-y-2 pt-1">
          <Textarea
            rows={2}
            maxLength={500}
            value={noteDraft}
            onChange={(e) => onNoteChange(e.target.value)}
            placeholder="写一句你的人工判断，导出时会一起带上"
          />
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={onSaveNote} disabled={pendingNote}>
              {pendingNote ? "保存中…" : "保存备注"}
            </Button>
            <span className="text-xs text-stone-400">{noteDraft.length}/500</span>
          </div>
        </div>
      ) : null}
    </Card>
  );
}
