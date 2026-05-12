import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { db, RoundRow } from '../db/postgres';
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

router.post(
  '/game/start',
  verifyToken,
  verifyRequestSignatureMiddleware,
  replayProtection,
  nonceValidation,
  rateLimitMiddleware('start'),
  async (req: Request, res: Response): Promise<void> => {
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
      await db.insertRound({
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

    let round: RoundRow | null;
    try {
      round = await db.getRoundForUser(roundId, userId);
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

    const locked = await acquireRoundLock(roundId);
    if (!locked) {
      res.status(409).json({
        error: 'Round is currently being processed — please wait',
        code: 'ROUND_LOCKED',
      });
      return;
    }

    try {
      await db.updateRound(roundId, { selectedCard, status: 'locked' });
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

    let round: RoundRow | null;
    try {
      round = await db.getRoundForUser(roundId, userId);
    } catch (err) {
      console.error('DB error in /game/reveal:', err);
      res.status(500).json({ error: 'Database error', code: 'DB_ERROR' });
      return;
    }

    if (!round) {
      res.status(404).json({ error: 'Round not found', code: 'ROUND_NOT_FOUND' });
      return;
    }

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

    const stillLocked = await isRoundLocked(roundId);
    if (!stillLocked) {
      console.warn(`Round ${roundId} lock expired before reveal`);
    }

    broadcast(userId, {
      type: 'reveal_started',
      payload: { roundId, userId },
      timestamp: Date.now(),
    });

    const winningCard = deriveWinningCard(round.serverSeed, round.clientSeed!, round.nonce);
    const verified = verifyCommitment(
      round.commitmentHash,
      round.serverSeed,
      round.clientSeed!,
      round.nonce
    );
    const revealedAt = new Date().toISOString();

    try {
      await db.updateRound(roundId, { winningCard, status: 'revealed', revealedAt });
    } catch (err) {
      console.error('DB error in reveal update:', err);
      res.status(500).json({ error: 'Database error', code: 'DB_ERROR' });
      return;
    }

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
  async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    const userId = req.userId!;

    try {
      const round = await db.getRoundForUser(id, userId);

      if (!round) {
        res.status(404).json({ error: 'Round not found', code: 'ROUND_NOT_FOUND' });
        return;
      }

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

router.get(
  '/game/verify/:id',
  async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;

    try {
      const round = await db.getRound(id);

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
