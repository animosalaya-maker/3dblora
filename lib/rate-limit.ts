import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

type LimitResult = { success: boolean; reset: number };

let authLimiter: Ratelimit | null = null;
let projectLimiter: Ratelimit | null = null;
let adminLimiter: Ratelimit | null = null;
let adminReadLimiter: Ratelimit | null = null;
let aiMinuteLimiter: Ratelimit | null = null;
let aiDailyLimiter: Ratelimit | null = null;
const aiDailyByLimit = new Map<number, Ratelimit>();
let redisClient: Redis | null = null;

/** Per-account AI limits (spec §6.6): requests that reach Gemini are capped per minute and per day. */
export const AI_LIMITS = { perMinute: 15, perDay: 300 } as const;

function getLimiters() {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  const redis = redisClient ??= new Redis({ url, token });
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
  adminLimiter ??= new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(30, "1 m"),
    prefix: "belora:admin"
  });
  adminReadLimiter ??= new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(120, "1 m"),
    prefix: "belora:admin-read"
  });
  aiMinuteLimiter ??= new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(AI_LIMITS.perMinute, "1 m"),
    prefix: "belora:ai-minute"
  });
  aiDailyLimiter ??= new Ratelimit({
    redis,
    limiter: Ratelimit.fixedWindow(AI_LIMITS.perDay, "1 d"),
    prefix: "belora:ai-day"
  });
  return { authLimiter, projectLimiter, adminLimiter, adminReadLimiter, aiMinuteLimiter, aiDailyLimiter };
}

/**
 * AI requests: the general project limit plus a per-minute and a per-day cap for each account.
 * `daily` tells the caller which cap was hit so it can explain it.
 */
export async function enforceAiLimit(userId: string, perDay: number = AI_LIMITS.perDay): Promise<LimitResult & { daily: boolean; perDay: number }> {
  const limiters = getLimiters();
  if (!limiters) {
    if (process.env.NODE_ENV === "production") throw new Error("RATE_LIMIT_NOT_CONFIGURED");
    return { success: true, reset: Date.now() + 60_000, daily: false, perDay };
  }
  const minute = await limiters.aiMinuteLimiter.limit(userId);
  if (!minute.success) return { success: false, reset: minute.reset, daily: false, perDay };
  // Each plan's daily cap has its own counter; the default cap keeps the original key prefix.
  let daily = perDay === AI_LIMITS.perDay ? limiters.aiDailyLimiter : aiDailyByLimit.get(perDay);
  if (!daily) {
    daily = new Ratelimit({ redis: redisClient!, limiter: Ratelimit.fixedWindow(perDay, "1 d"), prefix: "belora:ai-day:" + perDay });
    aiDailyByLimit.set(perDay, daily);
  }
  const day = await daily.limit(userId);
  return { success: day.success, reset: day.reset, daily: !day.success, perDay };
}

export async function enforceRateLimit(key: string, kind: "auth" | "projects" | "admin" | "adminRead"): Promise<LimitResult> {
  const limiters = getLimiters();
  if (!limiters) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("RATE_LIMIT_NOT_CONFIGURED");
    }
    return { success: true, reset: Date.now() + 60_000 };
  }
  const limiter = kind === "auth" ? limiters.authLimiter : kind === "admin" ? limiters.adminLimiter : kind === "adminRead" ? limiters.adminReadLimiter : limiters.projectLimiter;
  const result = await limiter.limit(key);
  return { success: result.success, reset: result.reset };
}
