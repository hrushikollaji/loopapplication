import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

/**
 * General API rate limiter: 100 requests per hour per user
 * Used for all authenticated API endpoints
 */
export const apiRatelimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.slidingWindow(100, "1 h"),
  analytics: true,
  prefix: "@upstash/ratelimit/api",
});

/**
 * Expensive operations rate limiter: 10 requests per hour per user
 * Used for operations that consume AI tokens:
 * - POST /api/feedback/classify (Claude + Voyage AI)
 * - POST /api/ask-loop (Voyage AI + Claude)
 * - POST /api/themes/cluster (Multiple embeddings)
 */
export const expensiveOpsRatelimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.slidingWindow(10, "1 h"),
  analytics: true,
  prefix: "@upstash/ratelimit/expensive-ops",
});

/**
 * AI query rate limiter: 30 requests per hour per user
 * Used for high-volume but cheaper operations:
 * - GET /api/feedback with search
 * - Ask LOOP queries (when not rate limited by expensive ops)
 */
export const aiQueryRatelimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.slidingWindow(30, "1 h"),
  analytics: true,
  prefix: "@upstash/ratelimit/ai-query",
});
