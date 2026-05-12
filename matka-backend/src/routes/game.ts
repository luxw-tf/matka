import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { openDb } from '../db/migrate';
import type { RoundRow } from '../db/migrate';
import {
  generateServerSeed,
  computeCommitmentHash,
  verifyCommitment,
  deriveWinningCard,
} from '../crypto/commitment';
import { issueToken, verifyToken, verifyRequestSignatureMiddleware } from '../middleware/auth';
import { rateLimitMiddleware } from '../middleware/rateLimit';
import {
  replayProtection,
  nonceValidation,
  revealCooldownGuard,
  isDuplicateReveal,
} from '../middleware/antiCheat';
import {
  acquireRoundLock,
  isRoundLocked,
  setRevealCooldown,
} from '../redis/locks';
import { broadcast } from '../websocket/handler';
import type {
  StartRoundResponse,
  LockRoundResponse,
  RevealResponse,
  VerifyResponse,
} from '../types';
import { z } from 'zod';

const router = Router();

// ─── Zod Schemas ──────────────────────────────────────────────────────────────

const StartSchema = z.object({
  clientSeed: z.string().min(8).max(128),
  nonce: z.number().int().positive(),
});

const LockSchema = z.object({
  roundId: z.string().uuid(),
  selectedCard: z.number().int().min(0).max(2),
  nonce: z.number().int().positive(),
});

const RevealSchema = z.object({
  roundId: z.string().uuid(),
  nonce: z.number().int().positive(),
});

// ─── POST /api/auth/token ─────────────────────────────────────────────────────

router.post('/auth/token', (req: Request, res: Response): void => {
  const { walletPubkey } = req.body as { walletPubkey?: string };
  if (!walletPubkey || typeof walletPubkey !== 'string' || walletPubkey.length < 32) {
    res.status(400).json({ error: 'Invalid walletPubkey', code: 'INVALID_PUBKEY' });
    return;
  }
  const token = issueToken(walletPubkey);
  res.json({ token, expiresIn: process.env.JWT_EXPIRES_IN ?? '15m' });
});

// ─── POST /api/game/start ─────────────────────────────────────────────────────
// Creates a new round with a committed server seed.
// Returns commitmentHash to the player BEFORE the game starts.

router.post(
  '/game/start',
  verifyToken,
  verifyRequestSignatureMiddleware,
  replayProtection,
  nonceValidation,
  rateLimitMiddleware('start'),
  (req: Request, res: Response): void => {
    const parsed = StartSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message, code: 'VALIDATION_ERROR' });
      return;
    }

    const { clientSeed, nonce } = parsed.data;
    const userId = req.userId!;

    const serverSeed = generateServerSeed();
    const commitmentHash = computeCommitmentHash(serverSeed, clientSeed, nonce);
    const roundId = uuidv4();
    const createdAt = new Date().toISOString();

    try {
      const db = openDb();
      db.insert({
        id: roundId,
        userId,
        serverSeed,
        commitmentHash,
        clientSeed,
        nonce,
        selectedCard: null,
        winningCard: null,
        status: 'created',
        createdAt,
        revealedAt: null,
      });
    } catch (err) {
      console.error('DB error in /game/start:', err);
      res.status(500).json({ error: 'Database error', code: 'DB_ERROR' });
      return;
    }

    // Broadcast WebSocket event (non-blocking)
    broadcast(userId, {
      type: 'round_created',
      payload: { roundId, commitmentHash, userId },
      timestamp: Date.now(),
    });

    const response: StartRoundResponse = {
      roundId,
      commitmentHash,
      status: 'created',
    };
    res.status(201).json(response);
  }
);

// ─── POST /api/game/lock ──────────────────────────────────────────────────────
// Locks in the player's card selection. Must be called BEFORE the Anchor tx
// so the server records the selection before the on-chain commitment.

router.post(
  '/game/lock',
  verifyToken,
  verifyRequestSignatureMiddleware,
  replayProtection,
  nonceValidation,
  rateLimitMiddleware('lock'),
  async (req: Request, res: Response): Promise<void> => {
    const parsed = LockSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message, code: 'VALIDATION_ERROR' });
      return;
    }

    const { roundId, selectedCard } = parsed.data;
    const userId = req.userId!;

    // Verify the round belongs to this user and is in 'created' state
    let round: RoundRow | undefined;
    try {
      const db = openDb();
      round = db.getByIdAndUser(roundId, userId);
    } catch (err) {
      console.error('DB error in /game/lock:', err);
      res.status(500).json({ error: 'Database error', code: 'DB_ERROR' });
      return;
    }

    if (!round) {
      res.status(404).json({ error: 'Round not found', code: 'ROUND_NOT_FOUND' });
      return;
    }
    if (round.status !== 'created') {
      res.status(409).json({
        error: `Round is already in status '${round.status}'`,
        code: 'ROUND_NOT_LOCKABLE',
      });
      return;
    }

    // Acquire Redis lock — prevents race conditions / duplicate submissions
    const locked = await acquireRoundLock(roundId);
    if (!locked) {
      res.status(409).json({
        error: 'Round is currently being processed — please wait',
        code: 'ROUND_LOCKED',
      });
      return;
    }

    try {
      const db = openDb();
      db.update(roundId, { selectedCard, status: 'locked' });
    } catch (err) {
      console.error('DB error updating lock:', err);
      res.status(500).json({ error: 'Database error', code: 'DB_ERROR' });
      return;
    }

    broadcast(userId, {
      type: 'round_locked',
      payload: { roundId, userId },
      timestamp: Date.now(),
    });

    const response: LockRoundResponse = { roundId, status: 'locked', locked: true };
    res.json(response);
  }
);

// ─── POST /api/game/reveal ────────────────────────────────────────────────────
// Reveals the server seed and winning card AFTER the Anchor tx confirms.
// Idempotent: repeated calls return the same result.

router.post(
  '/game/reveal',
  verifyToken,
  verifyRequestSignatureMiddleware,
  replayProtection,
  nonceValidation,
  rateLimitMiddleware('reveal'),
  revealCooldownGuard,
  async (req: Request, res: Response): Promise<void> => {
    const parsed = RevealSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message, code: 'VALIDATION_ERROR' });
      return;
    }

    const { roundId } = parsed.data;
    const userId = req.userId!;

    let round: RoundRow | undefined;
    try {
      const db = openDb();
      round = db.getByIdAndUser(roundId, userId);
    } catch (err) {
      console.error('DB error in /game/reveal:', err);
      res.status(500).json({ error: 'Database error', code: 'DB_ERROR' });
      return;
    }

    if (!round) {
      res.status(404).json({ error: 'Round not found', code: 'ROUND_NOT_FOUND' });
      return;
    }

    // Idempotent reveal — if already revealed, return cached result
    if (isDuplicateReveal(round.status)) {
      const winningCard = round.winningCard!;
      const response: RevealResponse = {
        roundId,
        serverSeed: round.serverSeed,
        clientSeed: round.clientSeed!,
        nonce: round.nonce,
        commitmentHash: round.commitmentHash,
        winningCard,
        selectedCard: round.selectedCard!,
        correct: round.selectedCard === winningCard,
        verified: true,
        status: 'revealed',
      };
      res.json(response);
      return;
    }

    if (round.status !== 'locked') {
      res.status(409).json({
        error: `Cannot reveal a round in status '${round.status}' — lock the round first`,
        code: 'ROUND_NOT_REVEALABLE',
      });
      return;
    }

    // Verify the round lock exists (ensures select_card tx was submitted)
    const stillLocked = await isRoundLocked(roundId);
    if (!stillLocked) {
      // Lock TTL expired — allow reveal anyway (timeout edge case)
      console.warn(`Round ${roundId} lock expired before reveal`);
    }

    broadcast(userId, {
      type: 'reveal_started',
      payload: { roundId, userId },
      timestamp: Date.now(),
    });

    // Derive the winning card from committed seeds
    const winningCard = deriveWinningCard(round.serverSeed, round.clientSeed!, round.nonce);
    const verified = verifyCommitment(
      round.commitmentHash,
      round.serverSeed,
      round.clientSeed!,
      round.nonce
    );
    const revealedAt = new Date().toISOString();

    try {
      const db = openDb();
      db.update(roundId, { winningCard, status: 'revealed', revealedAt });
    } catch (err) {
      console.error('DB error in reveal update:', err);
      res.status(500).json({ error: 'Database error', code: 'DB_ERROR' });
      return;
    }

    // Set reveal cooldown to prevent spam
    await setRevealCooldown(userId);

    const correct = round.selectedCard === winningCard;

    broadcast(userId, {
      type: 'reveal_completed',
      payload: {
        roundId,
        userId,
        correct,
        winningCard,
        selectedCard: round.selectedCard!,
        serverSeed: round.serverSeed,
        commitmentHash: round.commitmentHash,
      },
      timestamp: Date.now(),
    });

    const response: RevealResponse = {
      roundId,
      serverSeed: round.serverSeed,
      clientSeed: round.clientSeed!,
      nonce: round.nonce,
      commitmentHash: round.commitmentHash,
      winningCard,
      selectedCard: round.selectedCard!,
      correct,
      verified,
      status: 'revealed',
    };
    res.json(response);
  }
);

// ─── GET /api/game/round/:id ──────────────────────────────────────────────────

router.get(
  '/game/round/:id',
  verifyToken,
  rateLimitMiddleware('verify'),
  (req: Request, res: Response): void => {
    const { id } = req.params;
    const userId = req.userId!;

    try {
      const db = openDb();
      const round = db.getByIdAndUser(id, userId);

      if (!round) {
        res.status(404).json({ error: 'Round not found', code: 'ROUND_NOT_FOUND' });
        return;
      }

      // Omit serverSeed if not yet revealed
      const safe = round.status === 'revealed'
        ? round
        : { ...round, serverSeed: '[hidden until reveal]' };

      res.json(safe);
    } catch (err) {
      console.error('DB error in /game/round:', err);
      res.status(500).json({ error: 'Database error', code: 'DB_ERROR' });
    }
  }
);

// ─── GET /api/game/verify/:id ─────────────────────────────────────────────────
// Provably-fair verification endpoint — anyone can verify any revealed round.

router.get(
  '/game/verify/:id',
  (req: Request, res: Response): void => {
    const { id } = req.params;

    try {
      const db = openDb();
      const round = db.getById(id);

      if (!round) {
        res.status(404).json({ error: 'Round not found', code: 'ROUND_NOT_FOUND' });
        return;
      }
      if (round.status !== 'revealed') {
        res.status(409).json({
          error: 'Round not yet revealed — verification only available post-reveal',
          code: 'NOT_REVEALED',
        });
        return;
      }

      const computedHash = computeCommitmentHash(
        round.serverSeed,
        round.clientSeed!,
        round.nonce
      );
      const verified = computedHash === round.commitmentHash;

      const response: VerifyResponse = {
        roundId: id,
        verified,
        computedHash,
        storedHash: round.commitmentHash,
        winningCard: round.winningCard!,
      };
      res.json(response);
    } catch (err) {
      console.error('DB error in /game/verify:', err);
      res.status(500).json({ error: 'Database error', code: 'DB_ERROR' });
    }
  }
);

export default router;
