import { and, asc, eq } from "drizzle-orm";
import type { AppDb } from "../db/client";
import { issueEvents, issues, reviews, type Issue } from "../db/schema";
import type { Decision, EventType } from "../domain/constants";
import type { AcceptedIssue } from "../domain/validation";

export function listIssuesForReview(db: AppDb, reviewId: string): Issue[] {
  return db
    .select()
    .from(issues)
    .where(eq(issues.reviewId, reviewId))
    .orderBy(asc(issues.blockId), asc(issues.createdAt))
    .all();
}

/**
 * 用新一批结果替换旧结果：先删后插，同一个事务。
 * 这样"同一 review 跑两次"不会出现两批问题（幂等的落库部分）。
 */
export function replaceIssues(
  db: AppDb,
  input: { reviewId: string; jobId: string; accepted: AcceptedIssue[]; now: number; newId: () => string },
): number {
  return db.transaction((tx) => {
    tx.delete(issues).where(eq(issues.reviewId, input.reviewId)).run();

    let inserted = 0;
    for (const issue of input.accepted) {
      tx.insert(issues)
        .values({
          id: input.newId(),
          reviewId: input.reviewId,
          jobId: input.jobId,
          blockId: issue.blockId,
          quote: issue.quote,
          quoteNorm: issue.quoteNorm,
          quoteStart: issue.quoteStart,
          quoteEnd: issue.quoteEnd,
          category: issue.category,
          severity: issue.severity,
          reason: issue.reason,
          suggestion: issue.suggestion,
          confidence: issue.confidence,
          decision: "pending",
          createdAt: input.now,
        })
        .onConflictDoNothing()
        .run();
      inserted += 1;
    }
    return inserted;
  });
}

export function getIssueForUser(
  db: AppDb,
  userId: string,
  issueId: string,
): Issue | undefined {
  return db
    .select({ issue: issues })
    .from(issues)
    .innerJoin(reviews, eq(reviews.id, issues.reviewId))
    .where(and(eq(issues.id, issueId), eq(reviews.userId, userId)))
    .get()?.issue;
}

export function updateIssueDecision(
  db: AppDb,
  issueId: string,
  input: { decision: Decision; note: string | null; now: number },
): void {
  db.update(issues)
    .set({
      decision: input.decision,
      note: input.note,
      decidedAt: input.now,
    })
    .where(eq(issues.id, issueId))
    .run();
}

export function logEvent(
  db: AppDb,
  input: {
    reviewId: string;
    issueId?: string;
    type: EventType;
    payload?: unknown;
    now: number;
  },
): void {
  db.insert(issueEvents)
    .values({
      id: crypto.randomUUID(),
      reviewId: input.reviewId,
      issueId: input.issueId ?? null,
      type: input.type,
      payload: input.payload === undefined ? null : JSON.stringify(input.payload),
      createdAt: input.now,
    })
    .run();
}

export function listEvents(db: AppDb, reviewId: string): Array<{ type: string; createdAt: number; payload: string | null }> {
  return db
    .select({ type: issueEvents.type, createdAt: issueEvents.createdAt, payload: issueEvents.payload })
    .from(issueEvents)
    .where(eq(issueEvents.reviewId, reviewId))
    .orderBy(asc(issueEvents.createdAt))
    .all();
}
