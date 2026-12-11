import { redis } from "@/lib/redis";

export interface RateLimitOptions {
  limit: number;
  windowSec: number;
}

/**
 * Temporary kill switch: set `RATE_LIMIT_DISABLED=true` to bypass every
 * Redis-backed rate limit and the email resend cooldown (e.g. during user
 * testing where many testers share one IP). Leave unset in normal operation.
 */
export function rateLimitingDisabled(): boolean {
  return process.env.RATE_LIMIT_DISABLED === "true";
}

// Fixed-window counter. First hit in a window sets the TTL; subsequent hits
// increment. `ok` is false once the count exceeds the limit.
export async function rateLimit(
  key: string,
  opts: RateLimitOptions,
): Promise<{ ok: boolean; remaining: number }> {
  if (rateLimitingDisabled()) return { ok: true, remaining: opts.limit };
  const redisKey = `ratelimit:${key}`;
  const count = await redis.incr(redisKey);
  if (count === 1) {
    await redis.expire(redisKey, opts.windowSec);
  }
  const remaining = Math.max(0, opts.limit - count);
  return { ok: count <= opts.limit, remaining };
}
