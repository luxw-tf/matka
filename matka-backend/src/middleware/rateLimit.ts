import { Request, Response, NextFunction } from 'express';
import { getRedis } from '../redis/client';

const STARTS_PER_MIN = parseInt(process.env.RATE_LIMIT_STARTS_PER_MIN ?? '5');
const REVEALS_PER_MIN = parseInt(process.env.RATE_LIMIT_REVEALS_PER_MIN ?? '10');

type RateLimitAction = 'start' | 'reveal' | 'lock' | 'verify';

const limits: Record<RateLimitAction, number> = {
  start: STARTS_PER_MIN,
  reveal: REVEALS_PER_MIN,
  lock: 20,
  verify: 60,
};

/**
 * Redis sliding-window rate limiter.
 * Key: ratelimit:{action}:{userId} — incremented with 60s TTL.
 */
async function checkRateLimit(userId: string, action: RateLimitAction): Promise<boolean> {
  const redis = getRedis();
  const key = `ratelimit:${action}:${userId}`;
  const count = await redis.incr(key);
  if (count === 1) {
    await redis.expire(key, 60); // 60-second window
  }
  return count <= limits[action];
}

/** Factory that returns a rate-limiting middleware for a specific action. */
export function rateLimitMiddleware(action: RateLimitAction) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const userId = req.userId;
    if (!userId) {
      res.status(401).json({ error: 'Unauthenticated', code: 'AUTH_MISSING' });
      return;
    }

    try {
      const allowed = await checkRateLimit(userId, action);
      if (!allowed) {
        res.status(429).json({
          error: `Too many ${action} requests — wait 60 seconds`,
          code: 'RATE_LIMIT_EXCEEDED',
        });
        return;
      }
    } catch {
      // If Redis is down, allow the request through (fail open for availability)
      console.warn('Rate limit check failed (Redis unavailable) — allowing request');
    }

    next();
  };
}
