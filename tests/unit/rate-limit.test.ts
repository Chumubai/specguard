import { describe, expect, it } from "vitest";
import { SlidingWindowLimiter } from "../../src/lib/domain/rate-limit";

describe("SlidingWindowLimiter", () => {
  it("窗口内只允许 N 次，超出给出等待时间", () => {
    const limiter = new SlidingWindowLimiter(3, 1_000);

    expect(limiter.check("u1", 0).allowed).toBe(true);
    expect(limiter.check("u1", 100).allowed).toBe(true);
    expect(limiter.check("u1", 200).allowed).toBe(true);

    const denied = limiter.check("u1", 500);
    expect(denied.allowed).toBe(false);
    // 最早一次在 0，窗口 1000，所以 500 时还要等 500ms
    expect(denied.retryAfterMs).toBe(500);
  });

  it("窗口滑过后自动恢复", () => {
    const limiter = new SlidingWindowLimiter(3, 1_000);
    limiter.check("u1", 0);
    limiter.check("u1", 100);
    limiter.check("u1", 200);

    expect(limiter.check("u1", 400).allowed).toBe(false);
    // 1001 时 0ms 那次已经过期，只剩 2 次
    const afterWindow = limiter.check("u1", 1_001);
    expect(afterWindow.allowed).toBe(true);
    expect(afterWindow.remaining).toBe(0);
  });

  it("不同 key 互不影响", () => {
    const limiter = new SlidingWindowLimiter(1, 1_000);
    expect(limiter.check("a", 0).allowed).toBe(true);
    expect(limiter.check("a", 1).allowed).toBe(false);
    expect(limiter.check("b", 1).allowed).toBe(true);
  });

  it("peek 只读，不消耗配额", () => {
    const limiter = new SlidingWindowLimiter(2, 1_000);
    limiter.check("u", 0);
    expect(limiter.peek("u", 0)).toBe(1);
    expect(limiter.peek("u", 0)).toBe(1);
    expect(limiter.check("u", 0).allowed).toBe(true);
    expect(limiter.peek("u", 0)).toBe(0);
  });

  it("reset 后重新计数", () => {
    const limiter = new SlidingWindowLimiter(1, 1_000);
    limiter.check("u", 0);
    expect(limiter.check("u", 0).allowed).toBe(false);
    limiter.reset("u");
    expect(limiter.check("u", 0).allowed).toBe(true);
  });
});
