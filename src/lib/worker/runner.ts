import type { AppDb } from "../db/client";
import { splitBlocks } from "../domain/blocks";
import type { JobErrorCode, JobStatus } from "../domain/constants";
import { acceptCandidates, type DroppedIssue } from "../domain/validation";
import { isLlmError, type LlmProvider } from "../llm/provider";
import { LlmParseError, parseLlmResponse } from "../llm/parse";
import {
  claimNextJob,
  markJobFailed,
  markJobSucceeded,
  reclaimStaleJobs,
  scheduleJobRetry,
  updateProgress,
} from "../repos/jobs";
import { logEvent, replaceIssues } from "../repos/issues";
import { getReviewById, updateReviewStatus } from "../repos/reviews";

/**
 * 一次任务处理。
 * 不放进 HTTP 里，也不依赖 Next：worker 进程与集成测试调用的是同一个函数。
 */

export const STALE_JOB_MS = 10 * 60 * 1000;
export const MAX_RETRYABLE_ATTEMPTS = 3;
export const MAX_PARSE_ATTEMPTS = 2;
const BACKOFF_MS = [2_000, 8_000, 30_000];

export interface RunnerOptions {
  db: AppDb;
  /** 按任务所属用户解析凭据：用户配置 > env > fake（见 llm/resolve.ts） */
  getProvider: (userId: string) => LlmProvider;
  now?: () => number;
  staleMs?: number;
}

export type RunOutcome =
  | { processed: false }
  | {
      processed: true;
      jobId: string;
      status: Extract<JobStatus, "succeeded" | "failed" | "queued">;
      errorCode?: string;
    };

export async function runOneJob(options: RunnerOptions): Promise<RunOutcome> {
  const now = options.now ?? (() => Date.now());
  const db = options.db;

  reclaimStaleJobs(db, now(), options.staleMs ?? STALE_JOB_MS);

  const job = claimNextJob(db, now());
  if (!job) return { processed: false };

  const review = getReviewById(db, job.reviewId);
  if (!review) {
    const t = now();
    markJobFailed(db, job.id, { now: t, code: "internal", message: "关联的审阅不存在" });
    return { processed: true, jobId: job.id, status: "failed", errorCode: "internal" };
  }

  updateReviewStatus(db, review.id, "running", now());

  const blocks = splitBlocks(review.sourceText);
  updateProgress(db, job.id, { done: 0, total: 1 });

  try {
    // 凭据在任务执行时才解析：用户可能刚在设置页换过 key
    const provider = options.getProvider(review.userId);
    const response = await provider.review({
      blocks,
      // 第二次尝试带上纠错提示：绝大多数非法 JSON 是"多说了一句话"
      repair: job.attempts > 1,
    });

    const parsed = parseLlmResponse(response.raw);
    const { accepted, dropped } = acceptCandidates(parsed.candidates, blocks);

    const finishedAt = now();
    const inserted = replaceIssues(db, {
      reviewId: review.id,
      jobId: job.id,
      accepted,
      now: finishedAt,
      newId: () => crypto.randomUUID(),
    });

    for (const item of dropped) {
      logEvent(db, {
        reviewId: review.id,
        type: dropEventType(item),
        payload: {
          reason: item.reason,
          blockId: item.candidate.blockId,
          category: item.candidate.category,
          quote: item.candidate.quote.slice(0, 80),
        },
        now: finishedAt,
      });
    }

    markJobSucceeded(db, job.id, {
      now: finishedAt,
      inputTokens: response.inputTokens,
      outputTokens: response.outputTokens,
      progressDone: 1,
      progressTotal: 1,
      issueCount: inserted,
      model: provider.name,
    });
    updateReviewStatus(db, review.id, "succeeded", finishedAt);
    logEvent(db, {
      reviewId: review.id,
      type: "job_succeeded",
      payload: {
        jobId: job.id,
        elapsedMs: finishedAt - (job.startedAt ?? finishedAt),
        issueCount: inserted,
        rejected: parsed.rejected,
      },
      now: finishedAt,
    });

    return { processed: true, jobId: job.id, status: "succeeded" };
  } catch (err) {
    return handleFailure({ db, jobId: job.id, reviewId: review.id, attempts: job.attempts, err, now });
  }
}

function handleFailure(input: {
  db: AppDb;
  jobId: string;
  reviewId: string;
  attempts: number;
  err: unknown;
  now: () => number;
}): RunOutcome {
  const { db, jobId, reviewId, attempts, err, now } = input;
  const t = now();
  const backoff = BACKOFF_MS[Math.min(attempts - 1, BACKOFF_MS.length - 1)];

  if (err instanceof LlmParseError) {
    logEvent(db, {
      reviewId,
      type: "llm_invalid_json",
      payload: { jobId, attempt: attempts, code: err.code, sample: err.sample },
      now: t,
    });

    if (attempts < MAX_PARSE_ATTEMPTS) {
      return retry(db, {
        jobId,
        reviewId,
        now: t,
        runAfter: t + backoff,
        code: "llm_invalid_json",
        message: err.message,
      });
    }

    return fail(db, {
      jobId,
      reviewId,
      now: t,
      code: "llm_invalid_json",
      message: err.message,
    });
  }

  if (isLlmError(err)) {
    if (err.retryable && attempts < MAX_RETRYABLE_ATTEMPTS) {
      return retry(db, {
        jobId,
        reviewId,
        now: t,
        runAfter: t + backoff,
        code: err.code,
        message: err.message,
      });
    }
    return fail(db, { jobId, reviewId, now: t, code: err.code, message: err.message });
  }

  const message = err instanceof Error ? err.message : String(err);
  return fail(db, { jobId, reviewId, now: t, code: "internal", message });
}

function retry(
  db: AppDb,
  input: {
    jobId: string;
    reviewId: string;
    now: number;
    runAfter: number;
    code: JobErrorCode;
    message: string;
  },
): RunOutcome {
  scheduleJobRetry(db, input.jobId, {
    now: input.now,
    runAfter: input.runAfter,
    code: input.code,
    message: input.message,
  });
  updateReviewStatus(db, input.reviewId, "queued", input.now);
  logEvent(db, {
    reviewId: input.reviewId,
    type: "job_retry_scheduled",
    payload: { jobId: input.jobId, runAfter: input.runAfter, code: input.code },
    now: input.now,
  });
  return {
    processed: true,
    jobId: input.jobId,
    status: "queued",
    errorCode: input.code,
  };
}

function fail(
  db: AppDb,
  input: {
    jobId: string;
    reviewId: string;
    now: number;
    code: JobErrorCode;
    message: string;
  },
): RunOutcome {
  markJobFailed(db, input.jobId, {
    now: input.now,
    code: input.code,
    message: input.message,
  });
  updateReviewStatus(db, input.reviewId, "failed", input.now);
  logEvent(db, {
    reviewId: input.reviewId,
    type: "job_failed",
    payload: { jobId: input.jobId, code: input.code, message: input.message.slice(0, 200) },
    now: input.now,
  });
  return {
    processed: true,
    jobId: input.jobId,
    status: "failed",
    errorCode: input.code,
  };
}

function dropEventType(item: DroppedIssue) {
  if (item.reason === "duplicate") return "drop_duplicate" as const;
  if (item.reason === "over_limit") return "drop_over_limit" as const;
  return "drop_invalid_quote" as const;
}
