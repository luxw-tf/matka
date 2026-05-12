import { Buffer } from 'buffer';
import { PublicKey } from '@solana/web3.js';

// ─── Program constants ────────────────────────────────────────────────────────

/** Deployed to Solana Devnet via Solana Playground */
export const PROGRAM_ID = new PublicKey(
  '8BQDdtf4ii9h9ACZfew9A3wCZQVYiBG2i7qdJjMENAGr'
);

export const HOUSE_VAULT_SEED = Buffer.from('house_vault');

export const LAMPORTS_PER_SOL = 1_000_000_000;

// ─── PDA Derivation ──────────────────────────────────────────────────────────

export function getHouseVaultPda(): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [HOUSE_VAULT_SEED],
    PROGRAM_ID
  );
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Convert SOL (float) → lamports (integer) */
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
