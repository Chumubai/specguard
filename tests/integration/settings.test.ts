import { afterEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import type { AppEnv } from "../../src/lib/env";
import { llmSettings } from "../../src/lib/db/schema";
import { listSettingsEvents } from "../../src/lib/repos/llm-settings";
import { resolveProviderForUser } from "../../src/lib/llm/resolve";
import {
  clearSettings,
  getSettingsView,
  saveSettings,
  testConnection,
} from "../../src/lib/services/llm-settings";
import { createReview, getReviewDetail, startReview } from "../../src/lib/services/reviews";
import { SAMPLE_DOC } from "../../src/lib/sample";
import { runOneJob } from "../../src/lib/worker/runner";
import { createTestDb } from "../helpers/db";

function makeEnv(overrides: Partial<AppEnv> = {}): AppEnv {
  return {
    dbPath: ":memory:",
    authSecret: "a".repeat(43),
    authSecretIsFallback: false,
    authUrl: "http://localhost:3000",
    deepseekApiKey: "",
    deepseekBaseUrl: "https://api.deepseek.com",
    deepseekModel: "deepseek-flash",
    llmProvider: "fake",
    ...overrides,
  };
}

const KEY = "sk-test-1234567890abcd";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("LLM 设置：存取与隔离", () => {
  it("保存后只返回掩码，数据库里是密文", () => {
    const t = createTestDb();
    try {
      const uid = crypto.randomUUID();
      const env = makeEnv();

      const view = saveSettings(
        t.db,
        uid,
        { preset: "deepseek", model: "deepseek-flash", apiKey: KEY },
        env,
        1_000,
      );

      expect(view.configured).toBe(true);
      expect(view.keyHint).toBe("sk-****abcd");
      expect(view.descriptor).toBe("user:deepseek:deepseek-flash");
      expect(view.source).toBe("user");
      expect(JSON.stringify(view)).not.toContain(KEY);

      const row = t.db
        .select()
        .from(llmSettings)
        .where(eq(llmSettings.userId, uid))
        .get();
      expect(row?.apiKeyCipher.startsWith("v1.")).toBe(true);
      expect(row?.apiKeyCipher).not.toContain(KEY);
    } finally {
      t.cleanup();
    }
  });

  it("更新时留空 apiKey 会沿用旧密钥，不清空", () => {
    const t = createTestDb();
    try {
      const uid = crypto.randomUUID();
      const env = makeEnv();

      saveSettings(t.db, uid, { preset: "deepseek", model: "deepseek-flash", apiKey: KEY }, env);
      const before = t.db
        .select()
        .from(llmSettings)
        .where(eq(llmSettings.userId, uid))
        .get();

      const view = saveSettings(
        t.db,
        uid,
        { preset: "siliconflow", model: "deepseek-ai/x", apiKey: null },
        env,
      );

      const after = t.db
        .select()
        .from(llmSettings)
        .where(eq(llmSettings.userId, uid))
        .get();

      expect(after?.apiKeyCipher).toBe(before?.apiKeyCipher);
      expect(view.descriptor).toBe("user:siliconflow:deepseek-ai/x");
    } finally {
      t.cleanup();
    }
  });

  it("清除后回退到环境变量或假 provider", () => {
    const t = createTestDb();
    try {
      const uid = crypto.randomUUID();
      const env = makeEnv();
      saveSettings(t.db, uid, { preset: "deepseek", model: "deepseek-flash", apiKey: KEY }, env);

      const view = clearSettings(t.db, uid, env);
      expect(view.configured).toBe(false);
      expect(view.source).toBe("fake");
      expect(view.keyHint).toBeNull();
    } finally {
      t.cleanup();
    }
  });

  it("用户之间互相看不到配置", () => {
    const t = createTestDb();
    try {
      const alice = crypto.randomUUID();
      const bob = crypto.randomUUID();
      const env = makeEnv();
      saveSettings(t.db, alice, { preset: "deepseek", model: "deepseek-flash", apiKey: KEY }, env);

      expect(getSettingsView(t.db, bob, env).configured).toBe(false);
      expect(getSettingsView(t.db, alice, env).configured).toBe(true);
    } finally {
      t.cleanup();
    }
  });

  it("换了 BETTER_AUTH_SECRET 后标记为无法解密，且不回退", () => {
    const t = createTestDb();
    try {
      const uid = crypto.randomUUID();
      saveSettings(
        t.db,
        uid,
        { preset: "deepseek", model: "deepseek-flash", apiKey: KEY },
        makeEnv(),
      );

      const rotated = makeEnv({ authSecret: "b".repeat(43) });
      const view = getSettingsView(t.db, uid, rotated);

      expect(view.decryptError).toBe(true);
      expect(view.descriptor).toBe("user:invalid");
      expect(view.warning).toContain("无法解密");
      expect(() => resolveProviderForUser(t.db, uid, rotated)).toThrowError(
        /无法解密/,
      );
    } finally {
      t.cleanup();
    }
  });
});

describe("凭据解析优先级", () => {
  it("用户配置优先于环境变量", () => {
    const t = createTestDb();
    try {
      const uid = crypto.randomUUID();
      const env = makeEnv({ deepseekApiKey: "sk-env-000000000000" });
      saveSettings(t.db, uid, { preset: "deepseek", model: "deepseek-flash", apiKey: KEY }, env);

      expect(resolveProviderForUser(t.db, uid, env).name).toBe(
        "user:deepseek:deepseek-flash",
      );
    } finally {
      t.cleanup();
    }
  });

  it("没有用户配置时用环境变量", () => {
    const t = createTestDb();
    try {
      const uid = crypto.randomUUID();
      const env = makeEnv({ deepseekApiKey: "sk-env-000000000000" });
      expect(resolveProviderForUser(t.db, uid, env).name).toBe(
        "env:deepseek:deepseek-flash",
      );
    } finally {
      t.cleanup();
    }
  });

  it("都没有时用假 provider", () => {
    const t = createTestDb();
    try {
      const uid = crypto.randomUUID();
      expect(resolveProviderForUser(t.db, uid, makeEnv()).name).toBe("fake:normal");
    } finally {
      t.cleanup();
    }
  });
});

describe("测试连接", () => {
  it("成功时返回延迟，DeepSeek 请求体带 thinking 关闭与 max_tokens=1", async () => {
    const t = createTestDb();
    try {
      const uid = crypto.randomUUID();
      const fetchMock = vi.fn(async () =>
        new Response(JSON.stringify({ choices: [{ message: { content: "pong" } }] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
      vi.stubGlobal("fetch", fetchMock);

      const result = await testConnection(
        t.db,
        uid,
        { preset: "deepseek", model: "deepseek-flash", apiKey: KEY },
        makeEnv(),
      );

      expect(result.ok).toBe(true);
      const call = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
      expect(call[0]).toBe("https://api.deepseek.com/chat/completions");
      const body = JSON.parse(String(call[1].body));
      expect(body.thinking).toEqual({ type: "disabled" });
      expect(body.max_tokens).toBe(1);
      expect(String(call[1].headers)).not.toContain(KEY);
    } finally {
      t.cleanup();
    }
  });

  it("OpenAI 预设不发 thinking 与 max_tokens（避免 400）", async () => {
    const t = createTestDb();
    try {
      const uid = crypto.randomUUID();
      const fetchMock = vi.fn(async () =>
        new Response(JSON.stringify({ choices: [{ message: { content: "pong" } }] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
      vi.stubGlobal("fetch", fetchMock);

      await testConnection(
        t.db,
        uid,
        { preset: "openai", model: "gpt-x", apiKey: KEY },
        makeEnv(),
      );

      const call = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
      const body = JSON.parse(String(call[1].body));
      expect(body.thinking).toBeUndefined();
      expect(body.max_tokens).toBeUndefined();
    } finally {
      t.cleanup();
    }
  });

  it("401 映射为 llm_auth，并记一条失败审计", async () => {
    const t = createTestDb();
    try {
      const uid = crypto.randomUUID();
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => new Response("unauthorized", { status: 401 })),
      );

      await expect(
        testConnection(
          t.db,
          uid,
          { preset: "deepseek", model: "deepseek-flash", apiKey: KEY },
          makeEnv(),
        ),
      ).rejects.toMatchObject({ code: "llm_auth" });

      const events = listSettingsEvents(t.db, uid);
      expect(events.some((e) => e.type === "llm_test_failed")).toBe(true);
    } finally {
      t.cleanup();
    }
  });
});

describe("worker 使用用户凭据", () => {
  it("密钥无法解密时任务失败并标记 llm_config", async () => {
    const t = createTestDb();
    try {
      const uid = crypto.randomUUID();
      const env = makeEnv();
      saveSettings(t.db, uid, { preset: "deepseek", model: "deepseek-flash", apiKey: KEY }, env);

      const { review } = createReview(t.db, { id: uid }, {
        title: "配置失效",
        sourceText: SAMPLE_DOC,
      });
      startReview(t.db, uid, review.id, { model: "user:deepseek:deepseek-flash" });

      const rotated = makeEnv({ authSecret: "c".repeat(43) });
      const outcome = await runOneJob({
        db: t.db,
        getProvider: (userId) => resolveProviderForUser(t.db, userId, rotated),
      });

      expect(outcome).toMatchObject({ status: "failed", errorCode: "llm_config" });
    } finally {
      t.cleanup();
    }
  });

  it("正常配置下任务成功，并把 job.model 覆盖为实际来源", async () => {
    const t = createTestDb();
    try {
      const uid = crypto.randomUUID();

      const { review } = createReview(t.db, { id: uid }, {
        title: "用户配置",
        sourceText: SAMPLE_DOC,
      });
      startReview(t.db, uid, review.id, { model: "user:deepseek:deepseek-flash" });

      const outcome = await runOneJob({
        db: t.db,
        getProvider: () => ({
          name: "user:deepseek:deepseek-flash",
          review: async () => ({ raw: '{"issues":[]}', latencyMs: 1 }),
          ping: async () => ({ ok: true, latencyMs: 1, message: "ok" }),
        }),
      });

      expect(outcome).toMatchObject({ status: "succeeded" });

      const detail = getReviewDetail(t.db, uid, review.id);
      expect(detail.job?.model).toBe("user:deepseek:deepseek-flash");
      expect(detail.review.status).toBe("succeeded");
    } finally {
      t.cleanup();
    }
  });
});
