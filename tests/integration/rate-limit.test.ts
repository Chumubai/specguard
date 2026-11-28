import { beforeEach, describe, expect, it } from "vitest";
import { ApiError } from "../../src/lib/http/errors";
import {
  getRemainingRunQuota,
  resetRunQuotaForTests,
} from "../../src/lib/services/rate-limit";
import { createReview, startReview } from "../../src/lib/services/reviews";
import { SAMPLE_DOC } from "../../src/lib/sample";
import { createTestDb } from "../helpers/db";

beforeEach(() => resetRunQuotaForTests());

function uniqueDoc(round: number): string {
  return `${SAMPLE_DOC}\n\n第 ${round} 轮补充说明，确保内容哈希不同。`;
}

describe("每用户提交限流", () => {
  it("连续 3 次新任务后，第 4 次返回 rate_limited", () => {
    const t = createTestDb();
    try {
      const uid = crypto.randomUUID();

      for (let round = 1; round <= 3; round += 1) {
        const { review } = createReview(t.db, { id: uid }, {
          title: `第 ${round} 份`,
          sourceText: uniqueDoc(round),
        });
        startReview(t.db, uid, review.id, { model: "fake" });
      }

      expect(getRemainingRunQuota(uid)).toBe(0);

      const { review } = createReview(t.db, { id: uid }, {
        title: "第 4 份",
        sourceText: uniqueDoc(4),
      });

      try {
        startReview(t.db, uid, review.id, { model: "fake" });
        expect.unreachable("第 4 次应当被拒绝");
      } catch (err) {
        expect(err).toBeInstanceOf(ApiError);
        expect((err as ApiError).code).toBe("rate_limited");
        expect((err as ApiError).status).toBe(429);
        expect((err as ApiError).message).toMatch(/秒后再试/);
      }
    } finally {
      t.cleanup();
    }
  });

  it("重复提交复用现有任务，不消耗配额", () => {
    const t = createTestDb();
    try {
      const uid = crypto.randomUUID();
      const { review } = createReview(t.db, { id: uid }, {
        title: "同一份",
        sourceText: uniqueDoc(1),
      });

      startReview(t.db, uid, review.id, { model: "fake" });
      expect(getRemainingRunQuota(uid)).toBe(2);

      const again = startReview(t.db, uid, review.id, { model: "fake" });
      expect(again.duplicate).toBe(true);
      expect(getRemainingRunQuota(uid)).toBe(2);
    } finally {
      t.cleanup();
    }
  });

  it("限流按用户隔离，不会误伤别人", () => {
    const t = createTestDb();
    try {
      const alice = crypto.randomUUID();
      const bob = crypto.randomUUID();

      for (let round = 1; round <= 3; round += 1) {
        const { review } = createReview(t.db, { id: alice }, {
          title: `alice ${round}`,
          sourceText: uniqueDoc(round),
        });
        startReview(t.db, alice, review.id, { model: "fake" });
      }

      const { review } = createReview(t.db, { id: bob }, {
        title: "bob 1",
        sourceText: uniqueDoc(9),
      });
      expect(() => startReview(t.db, bob, review.id, { model: "fake" })).not.toThrow();
    } finally {
      t.cleanup();
    }
  });
});
