import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, jsonFail, jsonOk } from "../../src/lib/http/errors";

afterEach(() => vi.restoreAllMocks());

describe("统一响应与错误映射", () => {
  it("成功响应包一层 data", async () => {
    const res = jsonOk({ id: "r1" }, 201);
    expect(res.status).toBe(201);
    await expect(res.json()).resolves.toEqual({ data: { id: "r1" } });
  });

  it("ApiError 保留 code 与状态码（429 限流）", async () => {
    const res = jsonFail(new ApiError("rate_limited", "提交太频繁", 429));
    expect(res.status).toBe(429);
    await expect(res.json()).resolves.toEqual({
      error: { code: "rate_limited", message: "提交太频繁" },
    });
  });

  it("越权统一是 404 而不是 403", async () => {
    const res = jsonFail(new ApiError("not_found", "审阅不存在", 404));
    expect(res.status).toBe(404);
  });

  it("未预期错误返回 500，且不把内部信息透给客户端", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    const res = jsonFail(new Error("数据库密码是 secret"));
    expect(res.status).toBe(500);

    const body = (await res.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe("internal");
    expect(body.error.message).not.toContain("密码");
    expect(body.error.message).toMatch(/追踪号/);
  });
});
