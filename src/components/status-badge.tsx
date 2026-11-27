import { Badge } from "@/components/ui";
import type { JobStatus, ReviewStatus } from "@/lib/domain/constants";

const REVIEW_LABELS: Record<ReviewStatus, string> = {
  draft: "未开始",
  queued: "排队中",
  running: "审阅中",
  succeeded: "已完成",
  failed: "失败",
};

const TONES: Record<ReviewStatus, "neutral" | "amber" | "blue" | "green" | "red"> = {
  draft: "neutral",
  queued: "amber",
  running: "blue",
  succeeded: "green",
  failed: "red",
};

export function StatusBadge({ status }: { status: ReviewStatus }) {
  return <Badge tone={TONES[status]}>{REVIEW_LABELS[status]}</Badge>;
}

export function JobStatusBadge({ status }: { status: JobStatus }) {
  const asReview: Record<JobStatus, ReviewStatus> = {
    queued: "queued",
    running: "running",
    succeeded: "succeeded",
    failed: "failed",
  };
  return <StatusBadge status={asReview[status]} />;
}

export { REVIEW_LABELS };
