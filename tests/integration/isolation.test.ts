import { describe, expect, it } from "vitest";
import { createFakeProvider } from "../../src/lib/llm/fake";
import { ApiError } from "../../src/lib/http/errors";
import {
  createReview,
  getReviewDetail,
  listReviews,
  startReview,
  updateIssue,
} from "../../src/lib/services/reviews";
import { runOneJob } from "../../src/lib/worker/runner";
import { SAMPLE_DOC } from "../../src/lib/sample";
import { createTestDb } from "../helpers/db";

describe("数据隔离（没有 RLS，靠仓储层 userId + 越权测试）", () => {
  it("用户 B 读不到用户 A 的审阅，越权返回 404 而不是 403", async () => {
    const t = createTestDb();
    try {
      const alice = { id: crypto.randomUUID() };
      const bob = { id: crypto.randomUUID() };

      const { review } = createReview(t.db, alice, {
        title: "A 的需求",
        sourceText: SAMPLE_DOC,
      });
      startReview(t.db, alice.id, review.id, { model: "fake" });
      await runOneJob({ db: t.db, getProvider: () => createFakeProvider() });

      expect(() => getReviewDetail(t.db, bob.id, review.id)).toThrowError(ApiError);
      try {
        getReviewDetail(t.db, bob.id, review.id);
      } catch (err) {
        expect((err as ApiError).code).toBe("not_found");
        expect((err as ApiError).status).toBe(404);
      }

      expect(listReviews(t.db, bob.id, { limit: 10 }).items).toHaveLength(0);
    } finally {
      t.cleanup();
    }
  });

  it("用户 B 改不了用户 A 的问题决策", async () => {
    const t = createTestDb();
    try {
      const alice = { id: crypto.randomUUID() };
      const bob = { id: crypto.randomUUID() };

      const { review } = createReview(t.db, alice, {
        title: "A 的需求",
        sourceText: SAMPLE_DOC,
      });
      startReview(t.db, alice.id, review.id, { model: "fake" });
      await runOneJob({ db: t.db, getProvider: () => createFakeProvider() });

      const detail = getReviewDetail(t.db, alice.id, review.id);
      const issueId = detail.issues[0].id;

      expect(() =>
        updateIssue(t.db, bob.id, issueId, { decision: "accepted" }),
      ).toThrowError(ApiError);

      // A 自己改仍然可以
      const updated = updateIssue(t.db, alice.id, issueId, { decision: "accepted" });
      expect(updated.decision).toBe("accepted");
    } finally {
      t.cleanup();
    }
  });
});
