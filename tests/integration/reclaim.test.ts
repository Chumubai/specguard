import { describe, expect, it } from "vitest";
import { claimNextJob, getJob } from "../../src/lib/repos/jobs";
import { listEvents } from "../../src/lib/repos/issues";
import { createReview, getReviewDetail, startReview } from "../../src/lib/services/reviews";
import { SAMPLE_DOC } from "../../src/lib/sample";
import { runOneJob, STALE_JOB_MS } from "../../src/lib/worker/runner";
import { createFakeProvider } from "../../src/lib/llm/fake";
import { createTestDb } from "../helpers/db";

describe("任务中断回收", () => {
  it("running 超时后会被打回队列，并重新领取执行", async () => {
    const t = createTestDb();
    try {
      const uid = crypto.randomUUID();
      const { review } = createReview(t.db, { id: uid }, {
        title: "中断回收",
        sourceText: SAMPLE_DOC,
      });
      const { job } = startReview(t.db, uid, review.id, { model: "fake" });

      const start = Date.now();
      const claimed = claimNextJob(t.db, start);
      expect(claimed?.id).toBe(job.id);
      expect(claimed?.status).toBe("running");
      expect(claimed?.attempts).toBe(1);

      // 模拟 worker 崩溃：locked_at 停在过去，超过 STALE_JOB_MS 没人处理
      const later = start + STALE_JOB_MS + 1;
      const outcome = await runOneJob({
        db: t.db,
        getProvider: () => createFakeProvider(),
        now: () => later,
        staleMs: STALE_JOB_MS,
      });

      expect(outcome).toMatchObject({ processed: true, status: "succeeded" });

      const after = getJob(t.db, job.id);
      expect(after?.status).toBe("succeeded");
      expect(after?.attempts).toBe(2); // 回收后再领取一次

      const events = listEvents(t.db, review.id).map((e) => e.type);
      expect(events).toContain("job_reclaimed");

      const detail = getReviewDetail(t.db, uid, review.id);
      expect(detail.review.status).toBe("succeeded");
    } finally {
      t.cleanup();
    }
  });
});
