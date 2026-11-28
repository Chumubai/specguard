import { RATE_LIMIT_MAX_RUNS, RATE_LIMIT_WINDOW_MS } from "../domain/constants";
import { SlidingWindowLimiter } from "../domain/rate-limit";
import { ApiError } from "../http/errors";

/**
 * 进程内存里的每用户限流。
 * 说明清楚边界：web 与 worker 是两个进程，配额只在 web 侧生效；
 * 重启即清空。真要多实例/持久化，得换 Redis 或数据库计数（见 D20）。
 */
const limiter = new SlidingWindowLimiter(RATE_LIMIT_MAX_RUNS, RATE_LIMIT_WINDOW_MS);

export function consumeRunQuota(userId: string, now = Date.now()): void {
  const result = limiter.check(userId, now);
  if (!result.allowed) {
    const seconds = Math.max(1, Math.ceil(result.retryAfterMs / 1000));
    throw new ApiError(
      "rate_limited",
      `提交太频繁：每 ${Math.round(RATE_LIMIT_WINDOW_MS / 60_000)} 分钟最多 ${RATE_LIMIT_MAX_RUNS} 次审阅，请 ${seconds} 秒后再试`,
      429,
    );
  }
}

export function getRemainingRunQuota(userId: string, now = Date.now()): number {
  return limiter.peek(userId, now);
}

/** 只给测试用：避免用例之间互相影响 */
export function resetRunQuotaForTests(): void {
  limiter.reset();
}
