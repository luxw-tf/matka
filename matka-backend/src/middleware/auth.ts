import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';

// ─── Config ───────────────────────────────────────────────────────────────────

const JWT_SECRET = process.env.JWT_SECRET ?? 'matka_dev_jwt_secret_change_in_prod_32chars_min';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN ?? '15m';
const HMAC_SECRET = process.env.HMAC_SECRET ?? 'matka_dev_hmac_secret_change_in_prod_32chars_min';

// ─── Augment Express Request ─────────────────────────────────────────────────

declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

// ─── JWT Issuance ─────────────────────────────────────────────────────────────

/**
 * Issues a JWT for the given wallet pubkey.
 * The `sub` claim is the wallet address.
 */
export function issueToken(walletPubkey: string): string {
  return jwt.sign(
    { sub: walletPubkey },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
}

// ─── JWT Verification Middleware ──────────────────────────────────────────────

/**
 * Express middleware that verifies the Authorization: Bearer <token> header.
 * Sets req.userId to the wallet pubkey on success.
 */
export function verifyToken(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing or invalid Authorization header', code: 'AUTH_MISSING' });
    return;
  }

  const token = authHeader.slice(7);
  try {
    const payload = jwt.verify(token, JWT_SECRET) as { sub: string };
    req.userId = payload.sub;
    next();
  } catch (err) {
    const message = err instanceof jwt.TokenExpiredError
      ? 'Token expired'
      : 'Invalid token';
    res.status(401).json({ error: message, code: 'AUTH_INVALID' });
  }
}

// ─── HMAC Request Signature Verification ─────────────────────────────────────

/**
 * Verifies the X-Request-Sig header against the request body using HMAC-SHA256.
 * This prevents request tampering in transit.
 *
 * In development mode, missing signatures are allowed (warning logged).
 */
export function verifyRequestSignatureMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const signature = req.headers['x-request-sig'] as string | undefined;

  // Skip in dev if no signature provided
  if (!signature) {
    if (process.env.NODE_ENV === 'production') {
      res.status(400).json({ error: 'Missing X-Request-Sig header', code: 'SIG_MISSING' });
      return;
    }
    next();
    return;
  }

  // Compute expected HMAC of the raw body
  const bodyStr = JSON.stringify(req.body);
  const expected = crypto
    .createHmac('sha256', HMAC_SECRET)
    .update(bodyStr)
    .digest('hex');

  // Constant-time comparison to prevent timing attacks
  try {
    const sigBuf = Buffer.from(signature, 'hex');
    const expectedBuf = Buffer.from(expected, 'hex');

    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      res.status(403).json({ error: 'Invalid request signature', code: 'SIG_INVALID' });
      return;
    }
  } catch {
    res.status(403).json({ error: 'Invalid request signature format', code: 'SIG_INVALID' });
    return;
  }

  next();
}
