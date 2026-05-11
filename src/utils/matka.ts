import { Buffer } from 'buffer';
import { PublicKey } from '@solana/web3.js';

// ─── Program constants ────────────────────────────────────────────────────────

/** Deployed to Solana Devnet via Solana Playground */
export const PROGRAM_ID = new PublicKey(
  '8qe344HvHHYPv94wfRpq4hT4SnHm63aPHGWU4YrudCbA'
);

export const HOUSE_VAULT_SEED = Buffer.from('house_vault');
export const GAME_SESSION_SEED = Buffer.from('game_session');

export const MIN_BET_LAMPORTS = 1_000_000;       // 0.001 SOL
export const MAX_BET_LAMPORTS = 1_000_000_000;   // 1 SOL
export const LAMPORTS_PER_SOL = 1_000_000_000;

// ─── PDA Derivation ──────────────────────────────────────────────────────────

export function getHouseVaultPda(): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [HOUSE_VAULT_SEED],
    PROGRAM_ID
  );
}

export function getGameSessionPda(playerPubkey: PublicKey): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [GAME_SESSION_SEED, playerPubkey.toBuffer()],
    PROGRAM_ID
  );
}

// ─── Types ───────────────────────────────────────────────────────────────────

export type GameStateKind =
  | 'waitingForVrf'
  | 'playing'
  | 'roundWon'
  | 'gameWon'
  | 'lost'
  | 'cashedOut'
  | 'expired';

export interface OnChainGameSession {
  player: PublicKey;
  betAmount: { toNumber(): number };
  targetNumber: number;
  currentRound: number;
  state: Record<string, Record<string, never>>;
  cardLayout: number[];
  targetCardIndex: number;
  entropySequence: { toNumber(): number };
  bump: number;
  createdAt: { toNumber(): number };
  timeoutAt: { toNumber(): number };
}

/** Normalise the Anchor enum object to a simple string key */
export function parseGameState(state: Record<string, unknown>): GameStateKind {
  const key = Object.keys(state)[0];
  const map: Record<string, GameStateKind> = {
    waitingForVrf: 'waitingForVrf',
    playing: 'playing',
    roundWon: 'roundWon',
    gameWon: 'gameWon',
    lost: 'lost',
    cashedOut: 'cashedOut',
    expired: 'expired',
  };
  return map[key] ?? 'expired';
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Convert SOL (float) → lamports (integer BN-safe string) */
export function solToLamports(sol: number): number {
  return Math.round(sol * LAMPORTS_PER_SOL);
}

/** Convert lamports → SOL string for display */
export function lamportsToSol(lamports: number): string {
  return (lamports / LAMPORTS_PER_SOL).toFixed(4);
}

/** Sleep helper */
export const sleep = (ms: number) =>
  new Promise<void>((r) => setTimeout(r, ms));
