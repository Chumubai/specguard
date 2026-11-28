import { and, asc, eq, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import type { AppDb } from "../db/client";
import { reviewJobs, type ReviewJob } from "../db/schema";
import type { JobErrorCode, JobStatus } from "../domain/constants";
import { logEvent } from "./issues";

/** 任务表就是队列：状态机 + 退避时间 + 归属，全部落在这一张表上。 */

const ACTIVE: JobStatus[] = ["queued", "running"];

export interface NewJobInput {
  id: string;
  reviewId: string;
  runNo: number;
  model: string;
  promptVersion: string;
  now: number;
}

export function insertJob(db: AppDb, input: NewJobInput): ReviewJob {
  db.insert(reviewJobs)
    .values({
      id: input.id,
      reviewId: input.reviewId,
      status: "queued",
      runNo: input.runNo,
      attempts: 0,
      progressDone: 0,
      progressTotal: 0,
      model: input.model,
      promptVersion: input.promptVersion,
      runAfter: 0,
      createdAt: input.now,
    })
    .run();

  return getJob(db, input.id) as ReviewJob;
}

export function getJob(db: AppDb, jobId: string): ReviewJob | undefined {
  return db.select().from(reviewJobs).where(eq(reviewJobs.id, jobId)).get();
}

export function getActiveJob(db: AppDb, reviewId: string): ReviewJob | undefined {
  return db
    .select()
    .from(reviewJobs)
    .where(and(eq(reviewJobs.reviewId, reviewId), inArray(reviewJobs.status, ACTIVE)))
    .get();
}

export function getLatestJob(db: AppDb, reviewId: string): ReviewJob | undefined {
  return db
    .select()
    .from(reviewJobs)
    .where(eq(reviewJobs.reviewId, reviewId))
    .orderBy(sql`${reviewJobs.runNo} desc`)
    .get();
}

export function countJobs(db: AppDb, reviewId: string): number {
  const row = db
    .select({ value: sql<number>`count(*)` })
    .from(reviewJobs)
    .where(eq(reviewJobs.reviewId, reviewId))
    .get();
  return row?.value ?? 0;
}

/**
 * 排队位置（1 开始）。只对 queued 任务有意义；不在队列里返回 null。
 * 队列是全局的，所以统计的是「比它更早入队且仍在排队」的任务数 + 1。
 */
export function getQueuePosition(db: AppDb, jobId: string): number | null {
  const job = db
    .select({ status: reviewJobs.status, createdAt: reviewJobs.createdAt })
    .from(reviewJobs)
    .where(eq(reviewJobs.id, jobId))
    .get();

  if (!job || job.status !== "queued") return null;

  const row = db
    .select({ value: sql<number>`count(*)` })
    .from(reviewJobs)
    .where(
      and(eq(reviewJobs.status, "queued"), lt(reviewJobs.createdAt, job.createdAt)),
    )
    .get();

  return (row?.value ?? 0) + 1;
}

/**
 * 原子领取：先按队列顺序取一条 queued 且到期的，再改成 running。
 * better-sqlite3 是同步的，事务里不会插入其它写操作，因此两个 worker 也不会领到同一条。
 */
export function claimNextJob(db: AppDb, now: number): ReviewJob | null {
  const claimed = db.transaction((tx) => {
    const candidate = tx
      .select()
      .from(reviewJobs)
      .where(and(eq(reviewJobs.status, "queued"), lte(reviewJobs.runAfter, now)))
      .orderBy(asc(reviewJobs.createdAt))
      .limit(1)
      .get();

    if (!candidate) return null;

    tx.update(reviewJobs)
      .set({
        status: "running",
        attempts: candidate.attempts + 1,
        lockedAt: now,
        startedAt: candidate.startedAt ?? now,
        errorCode: null,
        errorMessage: null,
      })
      .where(and(eq(reviewJobs.id, candidate.id), eq(reviewJobs.status, "queued")))
      .run();

    return { ...candidate, status: "running", attempts: candidate.attempts + 1 } as ReviewJob;
  });

  if (claimed) {
    logEvent(db, {
      reviewId: claimed.reviewId,
      type: "job_claimed",
      payload: { jobId: claimed.id, attempt: claimed.attempts },
      now,
    });
  }

  return claimed;
}

/**
 * 失联回收：worker 崩了/重启了，running 超过 staleMs 的任务要能回到队列，
 * 否则界面会永远停在"审阅中"。这是原方案里"任务不会永久停在 running"的实现。
 */
export function reclaimStaleJobs(
  db: AppDb,
  now: number,
  staleMs: number,
): number {
  const threshold = now - staleMs;
  const stale = db
    .select()
    .from(reviewJobs)
    .where(
      and(
        eq(reviewJobs.status, "running"),
        or(isNull(reviewJobs.lockedAt), lte(reviewJobs.lockedAt, threshold)),
      ),
    )
    .all();

  for (const job of stale) {
    db.update(reviewJobs)
      .set({ status: "queued", runAfter: now, lockedAt: null })
      .where(eq(reviewJobs.id, job.id))
      .run();
    logEvent(db, {
      reviewId: job.reviewId,
      type: "job_reclaimed",
      payload: { jobId: job.id, lastLockedAt: job.lockedAt },
      now,
    });
  }

  return stale.length;
}

export function markJobSucceeded(
  db: AppDb,
  jobId: string,
  input: {
    now: number;
    inputTokens?: number;
    outputTokens?: number;
    progressDone: number;
    progressTotal: number;
    issueCount: number;
    /** 实际使用的凭据来源，例如 user:deepseek:deepseek-flash */
    model?: string;
  },
): void {
  db.update(reviewJobs)
    .set({
      status: "succeeded",
      finishedAt: input.now,
      lockedAt: null,
      errorCode: null,
      errorMessage: null,
      inputTokens: input.inputTokens ?? null,
      outputTokens: input.outputTokens ?? null,
      progressDone: input.progressDone,
      progressTotal: input.progressTotal,
      ...(input.model ? { model: input.model } : {}),
    })
    .where(eq(reviewJobs.id, jobId))
    .run();
}

export function markJobFailed(
  db: AppDb,
  jobId: string,
  input: { now: number; code: JobErrorCode; message: string },
): void {
  db.update(reviewJobs)
    .set({
      status: "failed",
      finishedAt: input.now,
      lockedAt: null,
      errorCode: input.code,
      errorMessage: input.message.slice(0, 500),
    })
    .where(eq(reviewJobs.id, jobId))
    .run();
}

export function scheduleJobRetry(
  db: AppDb,
  jobId: string,
  input: { now: number; runAfter: number; code: JobErrorCode; message: string },
): void {
  db.update(reviewJobs)
    .set({
      status: "queued",
      lockedAt: null,
      runAfter: input.runAfter,
      errorCode: input.code,
      errorMessage: input.message.slice(0, 500),
    })
    .where(eq(reviewJobs.id, jobId))
    .run();
}

export function updateProgress(
  db: AppDb,
  jobId: string,
  input: { done: number; total: number },
): void {
  db.update(reviewJobs)
    .set({ progressDone: input.done, progressTotal: input.total })
    .where(eq(reviewJobs.id, jobId))
    .run();
}
