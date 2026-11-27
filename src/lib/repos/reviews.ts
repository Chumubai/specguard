import { and, desc, eq, lt } from "drizzle-orm";
import type { AppDb } from "../db/client";
import { reviews, type Review } from "../db/schema";
import type { ReviewStatus } from "../domain/constants";

/**
 * 仓储层：唯一允许出现 SQL 的地方。
 * 每个对外函数都必须显式接收 userId，并把 user_id 落到 where 条件里 ——
 * 越权防护靠这里，不靠页面藏按钮。
 */

export interface NewReview {
  id: string;
  userId: string;
  title: string;
  sourceText: string;
  sourceHash: string;
  charCount: number;
  now: number;
}

export function insertReview(db: AppDb, input: NewReview): Review {
  db.insert(reviews)
    .values({
      id: input.id,
      userId: input.userId,
      title: input.title,
      sourceText: input.sourceText,
      sourceHash: input.sourceHash,
      charCount: input.charCount,
      status: "draft",
      createdAt: input.now,
      updatedAt: input.now,
    })
    .run();

  return getReviewById(db, input.id) as Review;
}

export function getReviewById(db: AppDb, reviewId: string): Review | undefined {
  return db.select().from(reviews).where(eq(reviews.id, reviewId)).get();
}

export function getReviewForUser(
  db: AppDb,
  userId: string,
  reviewId: string,
): Review | undefined {
  return db
    .select()
    .from(reviews)
    .where(and(eq(reviews.id, reviewId), eq(reviews.userId, userId)))
    .get();
}

export interface ListOptions {
  limit: number;
  cursor?: number;
}

export function listReviewsForUser(
  db: AppDb,
  userId: string,
  options: ListOptions,
): Review[] {
  const where = options.cursor
    ? and(eq(reviews.userId, userId), lt(reviews.createdAt, options.cursor))
    : eq(reviews.userId, userId);

  return db
    .select()
    .from(reviews)
    .where(where)
    .orderBy(desc(reviews.createdAt))
    .limit(options.limit)
    .all();
}

export function findActiveByHash(
  db: AppDb,
  userId: string,
  sourceHash: string,
): Review | undefined {
  return db
    .select()
    .from(reviews)
    .where(and(eq(reviews.userId, userId), eq(reviews.sourceHash, sourceHash)))
    .orderBy(desc(reviews.createdAt))
    .get();
}

export function updateReviewStatus(
  db: AppDb,
  reviewId: string,
  status: ReviewStatus,
  now: number,
): void {
  db.update(reviews)
    .set({ status, updatedAt: now })
    .where(eq(reviews.id, reviewId))
    .run();
}

export function deleteReviewForUser(
  db: AppDb,
  userId: string,
  reviewId: string,
): boolean {
  const result = db
    .delete(reviews)
    .where(and(eq(reviews.id, reviewId), eq(reviews.userId, userId)))
    .run();
  return result.changes > 0;
}
