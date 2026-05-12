import { getRedis } from './client';

// ─── Config ───────────────────────────────────────────────────────────────────

const ROUND_LOCK_TTL_MS = parseInt(process.env.ROUND_LOCK_TTL_MS ?? '300000'); // 5 min default
const REVEAL_COOLDOWN_MS = parseInt(process.env.REVEAL_COOLDOWN_MS ?? '2000');  // 2 sec default
const REQUEST_ID_TTL = 300; // 5 minutes in seconds

// ─── Round Locking ────────────────────────────────────────────────────────────

/**
 * Acquires an exclusive lock on a round (prevents double-submission).
 * Returns true if lock was acquired, false if already locked.
 */
export async function acquireRoundLock(roundId: string): Promise<boolean> {
  const redis = getRedis();
  const key = `lock:round:${roundId}`;
  try {
    // SET NX = only set if not exists; PX = expiry in ms
    const result = await redis.set(key, '1', 'PX', ROUND_LOCK_TTL_MS, 'NX');
    return result === 'OK';
  } catch {
    // If Redis is down, allow the operation (fail open)
    console.warn('acquireRoundLock: Redis unavailable — allowing operation');
    return true;
  }
}

/**
 * Checks if a round is currently locked.
 */
export async function isRoundLocked(roundId: string): Promise<boolean> {
  const redis = getRedis();
  const key = `lock:round:${roundId}`;
  try {
    const exists = await redis.exists(key);
    return exists === 1;
  } catch {
    return false;
  }
}

/**
 * Releases a round lock explicitly (e.g., after processing completes).
 */
export async function releaseRoundLock(roundId: string): Promise<void> {
  const redis = getRedis();
  const key = `lock:round:${roundId}`;
  try {
    await redis.del(key);
  } catch {
    // non-critical
  }
}

// ─── Reveal Cooldown ──────────────────────────────────────────────────────────

/**
 * Sets a reveal cooldown for a user to prevent rapid-fire reveal requests.
 */
export async function setRevealCooldown(userId: string): Promise<void> {
  const redis = getRedis();
  const key = `cooldown:reveal:${userId}`;
  try {
    await redis.set(key, Date.now().toString(), 'PX', REVEAL_COOLDOWN_MS);
  } catch {
    // non-critical
  }
}

/**
 * Returns remaining cooldown in ms, or 0 if no cooldown is active.
 */
export async function getRevealCooldown(userId: string): Promise<number> {
  const redis = getRedis();
  const key = `cooldown:reveal:${userId}`;
  try {
    const ttl = await redis.pttl(key);
    return ttl > 0 ? ttl : 0;
  } catch {
    return 0;
  }
}

// ─── Nonce Tracking ───────────────────────────────────────────────────────────

/**
 * Gets the last accepted nonce for a user.
 */
export async function getLastNonce(userId: string): Promise<number> {
  const redis = getRedis();
  const key = `nonce:${userId}`;
  try {
    const val = await redis.get(key);
    return val ? parseInt(val, 10) : 0;
  } catch {
    return 0;
  }
}

/**
 * Sets the last accepted nonce for a user.
 * TTL of 1 hour — nonces reset between sessions.
 */
export async function setNonce(userId: string, nonce: number): Promise<void> {
  const redis = getRedis();
  const key = `nonce:${userId}`;
  try {
    await redis.set(key, nonce.toString(), 'EX', 3600);
  } catch {
    // non-critical
  }
}

// ─── Replay Protection (Request ID dedup) ─────────────────────────────────────

/**
 * Marks a request ID as seen. Returns true if it's a new request ID,
 * false if it was already seen (duplicate / replay).
 */
export async function markRequestId(requestId: string): Promise<boolean> {
  const redis = getRedis();
  const key = `reqid:${requestId}`;
  try {
    const result = await redis.set(key, '1', 'EX', REQUEST_ID_TTL, 'NX');
    return result === 'OK';
  } catch {
    // If Redis is down, allow the request (fail open)
    return true;
  }
}

// ─── WebSocket Session Tracking ───────────────────────────────────────────────

/**
 * Records a WebSocket session in Redis (for cross-instance broadcasting in future).
 */
export async function setWsSession(userId: string, socketId: string): Promise<void> {
  const redis = getRedis();
  const key = `ws:session:${userId}`;
  try {
    await redis.set(key, socketId, 'EX', 3600); // 1 hour TTL
  } catch {
    // non-critical
  }
}

/**
 * Removes a WebSocket session from Redis.
 */
export async function removeWsSession(userId: string): Promise<void> {
  const redis = getRedis();
  const key = `ws:session:${userId}`;
  try {
    await redis.del(key);
  } catch {
    // non-critical
  }
}
