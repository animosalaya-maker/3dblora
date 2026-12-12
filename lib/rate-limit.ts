import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

type LimitResult = { success: boolean; reset: number };

let authLimiter: Ratelimit | null = null;
let projectLimiter: Ratelimit | null = null;

function getLimiters() {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  const redis = new Redis({ url, token });
  authLimiter ??= new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(8, "15 m"),
    prefix: "belora:auth"
  });
  projectLimiter ??= new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(120, "1 m"),
    prefix: "belora:projects"
  });
  return { authLimiter, projectLimiter };
}

export async function enforceRateLimit(key: string, kind: "auth" | "projects"): Promise<LimitResult> {
  const limiters = getLimiters();
  if (!limiters) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("RATE_LIMIT_NOT_CONFIGURED");
    }
    return { success: true, reset: Date.now() + 60_000 };
  }
  const limiter = kind === "auth" ? limiters.authLimiter : limiters.projectLimiter;
  const result = await limiter.limit(key);
  return { success: result.success, reset: result.reset };
}
