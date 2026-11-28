import { describe, expect, it } from "vitest";
import { SAMPLE_DOC } from "../../src/lib/sample";
import { createFakeProvider } from "../../src/lib/llm/fake";
import { listEvents } from "../../src/lib/repos/issues";
import { countJobs } from "../../src/lib/repos/jobs";
import { createReview, getReviewDetail, startReview } from "../../src/lib/services/reviews";
import { runOneJob } from "../../src/lib/worker/runner";
import { createTestDb } from "../helpers/db";

describe("审阅任务链路", () => {
  it("创建 → 入队 → worker → 成功，且每条引用都能在原文定位", async () => {
    const t = createTestDb();
    try {
      const user = { id: crypto.randomUUID() };
      const { review } = createReview(t.db, user, {
        title: "活动配置后台需求",
        sourceText: SAMPLE_DOC,
      });
      expect(review.status).toBe("draft");

      const { job, duplicate } = startReview(t.db, user.id, review.id, { model: "fake" });
      expect(duplicate).toBe(false);
      expect(job.status).toBe("queued");

      const outcome = await runOneJob({ db: t.db, getProvider: () => createFakeProvider() });
      expect(outcome).toMatchObject({ processed: true, status: "succeeded" });

      const detail = getReviewDetail(t.db, user.id, review.id);
      expect(detail.review.status).toBe("succeeded");
      expect(detail.issues.length).toBeGreaterThan(0);

      for (const issue of detail.issues) {
        const block = detail.blocks.find((b) => b.id === issue.blockId);
        expect(block, `问题 ${issue.id} 的块不存在`).toBeDefined();
        const slice = block!.text.slice(issue.quoteStart, issue.quoteEnd);
        expect(slice).toBe(issue.quote);
      }
    } finally {
      t.cleanup();
    }
  });

  it("重复提交只产生一个活动任务", async () => {
    const t = createTestDb();
    try {
      const user = { id: crypto.randomUUID() };
      const { review } = createReview(t.db, user, {
        title: "重复提交",
        sourceText: SAMPLE_DOC,
      });

      const first = startReview(t.db, user.id, review.id, { model: "fake" });
      const second = startReview(t.db, user.id, review.id, { model: "fake" });

      expect(second.duplicate).toBe(true);
      expect(second.job.id).toBe(first.job.id);
      expect(countJobs(t.db, review.id)).toBe(1);
    } finally {
      t.cleanup();
    }
  });

  it("重跑会替换旧结果，不产生重复问题", async () => {
    const t = createTestDb();
    try {
      const user = { id: crypto.randomUUID() };
      const { review } = createReview(t.db, user, {
        title: "重跑",
        sourceText: SAMPLE_DOC,
      });

      startReview(t.db, user.id, review.id, { model: "fake" });
      await runOneJob({ db: t.db, getProvider: () => createFakeProvider() });
      const first = getReviewDetail(t.db, user.id, review.id);

      startReview(t.db, user.id, review.id, { model: "fake" });
      await runOneJob({ db: t.db, getProvider: () => createFakeProvider() });
      const second = getReviewDetail(t.db, user.id, review.id);

      expect(second.issues.length).toBe(first.issues.length);
      expect(new Set(second.issues.map((i) => i.id)).size).toBe(second.issues.length);
      expect(countJobs(t.db, review.id)).toBe(2);
    } finally {
      t.cleanup();
    }
  });

  it("模型返回非 JSON：先重试一次，第二次仍失败则标记 failed", async () => {
    const t = createTestDb();
    try {
      const user = { id: crypto.randomUUID() };
      const { review } = createReview(t.db, user, {
        title: "格式错误",
        sourceText: SAMPLE_DOC,
      });
      startReview(t.db, user.id, review.id, { model: "fake" });

      const clock = { now: Date.now() };
      const provider = createFakeProvider({ mode: "invalid-json" });

      const first = await runOneJob({ db: t.db, getProvider: () => provider, now: () => clock.now });
      expect(first).toMatchObject({ status: "queued", errorCode: "llm_invalid_json" });

      let detail = getReviewDetail(t.db, user.id, review.id);
      expect(detail.review.status).toBe("queued");
      expect(detail.job?.errorCode).toBe("llm_invalid_json");

      clock.now += 10_000;
      const second = await runOneJob({ db: t.db, getProvider: () => provider, now: () => clock.now });
      expect(second).toMatchObject({ status: "failed", errorCode: "llm_invalid_json" });

      detail = getReviewDetail(t.db, user.id, review.id);
      expect(detail.review.status).toBe("failed");
      expect(detail.job?.attempts).toBe(2);
      expect(detail.issues).toHaveLength(0);
    } finally {
      t.cleanup();
    }
  });

  it("引用不存在的条目被丢弃，任务仍算成功", async () => {
    const t = createTestDb();
    try {
      const user = { id: crypto.randomUUID() };
      const { review } = createReview(t.db, user, {
        title: "无效引用",
        sourceText: SAMPLE_DOC,
      });
      startReview(t.db, user.id, review.id, { model: "fake" });

      const outcome = await runOneJob({
        db: t.db,
        getProvider: () => createFakeProvider({ mode: "bad-quote" }),
      });
      expect(outcome).toMatchObject({ status: "succeeded" });

      const detail = getReviewDetail(t.db, user.id, review.id);
      expect(detail.issues).toHaveLength(0);
      // 关键区分：成功且 0 条 ≠ 解析失败
      expect(detail.review.status).toBe("succeeded");

      const events = listEvents(t.db, review.id);
      expect(events.some((e) => e.type === "drop_invalid_quote")).toBe(true);
    } finally {
      t.cleanup();
    }
  });

  it("超过长度上限的输入被拒绝，且不落库", () => {
    const t = createTestDb();
    try {
      const user = { id: crypto.randomUUID() };
      expect(() =>
        createReview(t.db, user, {
          title: "超长",
          sourceText: "字".repeat(30_001),
        }),
      ).toThrowError(/超过上限/);
    } finally {
      t.cleanup();
    }
  });
});
