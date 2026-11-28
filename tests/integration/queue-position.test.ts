import { beforeEach, describe, expect, it } from "vitest";
import { createFakeProvider } from "../../src/lib/llm/fake";
import { resetRunQuotaForTests } from "../../src/lib/services/rate-limit";
import { createReview, getReviewDetail, startReview } from "../../src/lib/services/reviews";
import { SAMPLE_DOC } from "../../src/lib/sample";
import { runOneJob } from "../../src/lib/worker/runner";
import { createTestDb } from "../helpers/db";

beforeEach(() => resetRunQuotaForTests());

describe("排队位置", () => {
  it("按入队顺序给出 1/2，处理完第一个后第二个变成第 1 位", async () => {
    const t = createTestDb();
    try {
      const uid = crypto.randomUUID();
      const t0 = 1_700_000_000_000;

      const first = createReview(t.db, { id: uid }, {
        title: "第一份",
        sourceText: SAMPLE_DOC,
      });
      const second = createReview(t.db, { id: uid }, {
        title: "第二份",
        sourceText: `${SAMPLE_DOC}\n\n补充：第二份文档的额外说明。`,
      });

      startReview(t.db, uid, first.review.id, { model: "fake" }, t0);
      startReview(t.db, uid, second.review.id, { model: "fake" }, t0 + 1);

      expect(getReviewDetail(t.db, uid, first.review.id).queuePosition).toBe(1);
      expect(getReviewDetail(t.db, uid, second.review.id).queuePosition).toBe(2);

      await runOneJob({ db: t.db, getProvider: () => createFakeProvider() });

      // 第一个任务已结束，不再排队
      expect(getReviewDetail(t.db, uid, first.review.id).queuePosition).toBeNull();
      expect(getReviewDetail(t.db, uid, second.review.id).queuePosition).toBe(1);
    } finally {
      t.cleanup();
    }
  });
});
