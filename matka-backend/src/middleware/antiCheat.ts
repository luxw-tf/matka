import { Request, Response, NextFunction } from 'express';
import { markRequestId, getLastNonce, setNonce, getRevealCooldown } from '../redis/locks';

// ─── Replay Attack Prevention ─────────────────────────────────────────────────

/**
 * Checks X-Request-ID header for replay attacks.
 * Rejects any request whose ID has been seen in the last 5 minutes.
 */
export async function replayProtection(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const requestId = req.headers['x-request-id'] as string | undefined;

  if (!requestId) {
    // Skip in dev; enforce in prod
    if (process.env.NODE_ENV === 'production') {
      res.status(400).json({ error: 'Missing X-Request-ID header', code: 'REQUEST_ID_MISSING' });
      return;
    }
    next();
    return;
  }

  try {
    const isNew = await markRequestId(requestId);
    if (!isNew) {
      res.status(409).json({
        error: 'Duplicate request — this request ID was already processed',
        code: 'REPLAY_DETECTED',
      });
      return;
    }
  } catch {
    console.warn('Replay check failed (Redis unavailable) — allowing request');
  }

  next();
}

// ─── Nonce Validation ─────────────────────────────────────────────────────────

/**
 * Validates that the nonce in the request body is strictly greater than
 * the last accepted nonce for this user.
 * Requires req.userId to be set (call after verifyToken).
 */
export async function nonceValidation(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const userId = req.userId;
  if (!userId) {
    res.status(401).json({ error: 'Unauthenticated', code: 'AUTH_MISSING' });
    return;
  }

  const nonce: unknown = req.body?.nonce;
  if (typeof nonce !== 'number' || !Number.isInteger(nonce)) {
    res.status(400).json({ error: 'Request body must include integer nonce', code: 'NONCE_MISSING' });
    return;
  }

  try {
    const lastNonce = await getLastNonce(userId);
    if (nonce <= lastNonce) {
      res.status(400).json({
        error: `Nonce ${nonce} is not greater than last accepted nonce ${lastNonce}`,
        code: 'NONCE_INVALID',
      });
      return;
    }
    await setNonce(userId, nonce);
  } catch {
    console.warn('Nonce check failed (Redis unavailable) — allowing request');
  }

  next();
}

// ─── Reveal Cooldown Guard ────────────────────────────────────────────────────

/**
 * Blocks reveal requests that arrive within the cooldown window.
 */
export async function revealCooldownGuard(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const userId = req.userId;
  if (!userId) {
    res.status(401).json({ error: 'Unauthenticated', code: 'AUTH_MISSING' });
    return;
  }

  try {
    const remaining = await getRevealCooldown(userId);
    if (remaining > 0) {
      res.status(429).json({
        error: `Reveal cooldown active — wait ${remaining}ms`,
        code: 'REVEAL_COOLDOWN',
        retryAfterMs: remaining,
      });
      return;
    }
  } catch {
    console.warn('Cooldown check failed (Redis unavailable) — allowing request');
  }

  next();
}

// ─── Duplicate Reveal Detection ───────────────────────────────────────────────

/**
 * After a reveal is processed, mark it so subsequent identical calls
 * are idempotent rather than re-executing reveal logic.
 * Used in the game route — see routes/game.ts.
 */
export function isDuplicateReveal(status: string): boolean {
  return status === 'revealed';
}
