/**
 * 滑动窗口限流。
 * 不碰 IO、时间由调用方传入 —— 这样单测可以直接把时间"拨快"验证窗口过期。
 *
 * 为什么要滑动而不是固定窗口：固定窗口在边界处会放过 2 倍流量
 *（比如 09:59 提交 3 次、10:00 再提交 3 次）。
 */
export interface RateLimitResult {
  allowed: boolean;
  /** 本次允许后还剩几次 */
  remaining: number;
  /** 被拒时距离下一次可提交的毫秒数 */
  retryAfterMs: number;
}

export class SlidingWindowLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
  ) {}

  /** 尝试消费一次配额；会记录本次命中 */
  check(key: string, now: number): RateLimitResult {
    const recent = this.prune(key, now);

    if (recent.length >= this.max) {
      const oldest = recent[0];
      this.hits.set(key, recent);
      return {
        allowed: false,
        remaining: 0,
        retryAfterMs: Math.max(0, oldest + this.windowMs - now),
      };
    }

    recent.push(now);
    this.hits.set(key, recent);
    return { allowed: true, remaining: this.max - recent.length, retryAfterMs: 0 };
  }

  /** 只看剩余次数，不消费（给界面/测试用） */
  peek(key: string, now: number): number {
    return this.max - this.prune(key, now).length;
  }

  reset(key?: string): void {
    if (key === undefined) this.hits.clear();
    else this.hits.delete(key);
  }

  private prune(key: string, now: number): number[] {
    const cutoff = now - this.windowMs;
    const list = (this.hits.get(key) ?? []).filter((t) => t > cutoff);
    if (list.length === 0) this.hits.delete(key);
    else this.hits.set(key, list);
    return list;
  }
}
