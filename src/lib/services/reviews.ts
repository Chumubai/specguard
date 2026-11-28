import crypto from "node:crypto";
import type { AppDb } from "../db/client";
import type { Issue, Review, ReviewJob } from "../db/schema";
import {
  MAX_NOTE_CHARS,
  MAX_SOURCE_CHARS,
  MAX_TITLE_CHARS,
  type Decision,
} from "../domain/constants";
import { splitBlocks, type Block } from "../domain/blocks";
import { ApiError } from "../http/errors";
import { PROMPT_VERSION } from "../llm/prompt";
import { countJobs, getActiveJob, getLatestJob, getQueuePosition, insertJob } from "../repos/jobs";
import {
  getIssueForUser,
  listIssuesForReview,
  logEvent,
  updateIssueDecision,
} from "../repos/issues";
import {
  deleteReviewForUser,
  findActiveByHash,
  getReviewForUser,
  insertReview,
  listReviewsForUser,
  updateReviewStatus,
} from "../repos/reviews";
import { consumeRunQuota } from "./rate-limit";

/**
 * 业务服务层：路由只做鉴权 + 解析参数 + 调这里。
 * 集成测试可以直接测这一层，不用起 HTTP 服务器。
 */

export interface CreateReviewResult {
  review: Review;
  duplicate: boolean;
}

export function createReview(
  db: AppDb,
  user: { id: string },
  input: { title: string; sourceText: string },
  now = Date.now(),
): CreateReviewResult {
  const title = input.title.trim();
  if (!title) throw new ApiError("invalid_title", "标题不能为空");
  if ([...title].length > MAX_TITLE_CHARS) {
    throw new ApiError("invalid_title", `标题最多 ${MAX_TITLE_CHARS} 字`);
  }

  // 统一换行，保证 hash 与切块结果稳定
  const sourceText = input.sourceText.replace(/\r\n?/g, "\n").trim();
  const charCount = [...sourceText].length;

  if (!sourceText) throw new ApiError("invalid_source", "正文不能为空");
  if ([...sourceText.replace(/\s/g, "")].length < 20) {
    throw new ApiError("invalid_source", "正文太短，至少 20 个有效字符");
  }
  if (charCount > MAX_SOURCE_CHARS) {
    throw new ApiError(
      "source_too_long",
      `正文 ${charCount} 字，超过上限 ${MAX_SOURCE_CHARS} 字；请拆分后分别提交`,
      413,
    );
  }

  const sourceHash = crypto.createHash("sha256").update(sourceText).digest("hex");

  const existing = findActiveByHash(db, user.id, sourceHash);
  if (existing && (existing.status === "queued" || existing.status === "running")) {
    return { review: existing, duplicate: true };
  }

  const review = insertReview(db, {
    id: crypto.randomUUID(),
    userId: user.id,
    title,
    sourceText,
    sourceHash,
    charCount,
    now,
  });

  return { review, duplicate: false };
}

export function listReviews(
  db: AppDb,
  userId: string,
  options: { limit: number; cursor?: number },
) {
  const items = listReviewsForUser(db, userId, options);
  return {
    items,
    nextCursor:
      items.length === options.limit ? items[items.length - 1]?.createdAt : undefined,
  };
}

export interface ReviewDetail {
  review: Review;
  job: ReviewJob | null;
  issues: Issue[];
  blocks: Block[];
  /** 任务在队列中的位置（1 开始）；不在排队时为 null */
  queuePosition: number | null;
}

export function getReviewDetail(
  db: AppDb,
  userId: string,
  reviewId: string,
): ReviewDetail {
  const review = getReviewForUser(db, userId, reviewId);
  if (!review) throw new ApiError("not_found", "审阅不存在", 404);

  const job = getLatestJob(db, review.id) ?? null;

  return {
    review,
    job,
    issues: listIssuesForReview(db, review.id),
    blocks: splitBlocks(review.sourceText),
    queuePosition: job ? getQueuePosition(db, job.id) : null,
  };
}

export interface StartReviewResult {
  job: ReviewJob;
  duplicate: boolean;
}

export function startReview(
  db: AppDb,
  userId: string,
  reviewId: string,
  meta: { model: string },
  now = Date.now(),
): StartReviewResult {
  const review = getReviewForUser(db, userId, reviewId);
  if (!review) throw new ApiError("not_found", "审阅不存在", 404);

  const active = getActiveJob(db, reviewId);
  if (active) return { job: active, duplicate: true };

  // 只有真正新建任务才消耗配额：重复提交复用现有 job 不该被限流
  consumeRunQuota(userId, now);

  const runNo = countJobs(db, reviewId) + 1;

  try {
    const job = insertJob(db, {
      id: crypto.randomUUID(),
      reviewId,
      runNo,
      model: meta.model,
      promptVersion: PROMPT_VERSION,
      now,
    });

    updateReviewStatus(db, reviewId, "queued", now);
    logEvent(db, {
      reviewId,
      type: "job_queued",
      payload: { jobId: job.id, runNo },
      now,
    });

    return { job, duplicate: false };
  } catch (err) {
    // 并发下唯一索引会挡住第二次插入：返回已有那条，而不是 500
    if (isUniqueViolation(err)) {
      const existing = getActiveJob(db, reviewId);
      if (existing) return { job: existing, duplicate: true };
    }
    throw err;
  }
}

export function deleteReview(db: AppDb, userId: string, reviewId: string): void {
  const review = getReviewForUser(db, userId, reviewId);
  if (!review) throw new ApiError("not_found", "审阅不存在", 404);

  if (getActiveJob(db, reviewId)) {
    throw new ApiError("job_conflict", "任务进行中，暂时不能删除", 409);
  }

  // 外键 on delete cascade 会带走 job / issues
  deleteReviewForUser(db, userId, reviewId);
}

export function updateIssue(
  db: AppDb,
  userId: string,
  issueId: string,
  input: { decision?: Decision; note?: string | null },
  now = Date.now(),
): Issue {
  const issue = getIssueForUser(db, userId, issueId);
  if (!issue) throw new ApiError("not_found", "问题不存在", 404);

  if (
    input.note !== undefined &&
    input.note !== null &&
    [...input.note].length > MAX_NOTE_CHARS
  ) {
    throw new ApiError("note_too_long", `备注最多 ${MAX_NOTE_CHARS} 字`);
  }

  updateIssueDecision(db, issueId, {
    decision: input.decision ?? issue.decision,
    note: input.note === undefined ? issue.note : input.note,
    now,
  });

  return getIssueForUser(db, userId, issueId) as Issue;
}

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    typeof (err as { code?: unknown }).code === "string" &&
    (err as { code: string }).code.startsWith("SQLITE_CONSTRAINT")
  );
}
