/**
 * anchor-manual.ts
 *
 * Bypasses @coral-xyz/anchor's Program class (IDL format mismatch between
 * Anchor 0.26 program on-chain vs 0.30 npm package).
 *
 * Implements:
 *   - Anchor instruction discriminator computation (sha256("global:<name>")[0..8])
 *   - Manual Borsh arg serialization for each instruction
 *   - Manual GameSession + HouseVault deserialization from raw account data
 */

import {
  PublicKey,
  TransactionInstruction,
  Connection,
} from '@solana/web3.js';
import { PROGRAM_ID, HOUSE_VAULT_SEED, GAME_SESSION_SEED } from './matka';
import type { GameStateKind } from './matka';

// ─── Discriminator ────────────────────────────────────────────────────────────

const _discriminatorCache = new Map<string, Uint8Array>();

export async function getDiscriminator(instructionName: string): Promise<Uint8Array> {
  const key = `global:${instructionName}`;
  if (_discriminatorCache.has(key)) return _discriminatorCache.get(key)!;
  const data = new TextEncoder().encode(key);
  const hash = await crypto.subtle.digest('SHA-256', data);
  const disc = new Uint8Array(hash).slice(0, 8);
  _discriminatorCache.set(key, disc);
  return disc;
}

// ─── Borsh helpers ───────────────────────────────────────────────────────────

function writeu8(buf: DataView, offset: number, v: number): number {
  buf.setUint8(offset, v);
  return offset + 1;
}

function writeu64(buf: DataView, offset: number, v: bigint): number {
  buf.setBigUint64(offset, v, true); // little-endian
  return offset + 8;
}

// ─── Build instructions ───────────────────────────────────────────────────────

export async function buildInitializeHouseIx(
  authority: PublicKey,
): Promise<TransactionInstruction> {
  const disc = await getDiscriminator('initialize_house');
  const [houseVaultPda] = PublicKey.findProgramAddressSync([HOUSE_VAULT_SEED], PROGRAM_ID);

  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: authority,      isSigner: true,  isWritable: true  },
      { pubkey: houseVaultPda,  isSigner: false, isWritable: true  },
      { pubkey: new PublicKey('11111111111111111111111111111111'), isSigner: false, isWritable: false },
    ],
    data: Buffer.from(disc),
  });
}

export async function buildStartGameIx(
  player: PublicKey,
  betAmount: bigint,
  targetNumber: number,
): Promise<TransactionInstruction> {
  const disc = await getDiscriminator('start_game');
  const [houseVaultPda] = PublicKey.findProgramAddressSync([HOUSE_VAULT_SEED], PROGRAM_ID);
  const [gameSessionPda] = PublicKey.findProgramAddressSync(
    [GAME_SESSION_SEED, player.toBuffer()], PROGRAM_ID
  );

  // disc(8) + u64(8) + u8(1) = 17 bytes
  const buf = new ArrayBuffer(17);
  const view = new DataView(buf);
  disc.forEach((b, i) => view.setUint8(i, b));
  writeu64(view, 8, betAmount);
  writeu8(view, 16, targetNumber);

  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: player,         isSigner: true,  isWritable: true  },
      { pubkey: houseVaultPda,  isSigner: false, isWritable: true  },
      { pubkey: gameSessionPda, isSigner: false, isWritable: true  },
      { pubkey: new PublicKey('11111111111111111111111111111111'), isSigner: false, isWritable: false },
    ],
    data: Buffer.from(buf),
  });
}

export async function buildSelectCardIx(
  player: PublicKey,
  cardIndex: number,
): Promise<TransactionInstruction> {
  const disc = await getDiscriminator('select_card');
  const [houseVaultPda] = PublicKey.findProgramAddressSync([HOUSE_VAULT_SEED], PROGRAM_ID);
  const [gameSessionPda] = PublicKey.findProgramAddressSync(
    [GAME_SESSION_SEED, player.toBuffer()], PROGRAM_ID
  );

  // disc(8) + u8(1) = 9 bytes
  const buf = new ArrayBuffer(9);
  const view = new DataView(buf);
  disc.forEach((b, i) => view.setUint8(i, b));
  writeu8(view, 8, cardIndex);

  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: player,         isSigner: true,  isWritable: true  },
      { pubkey: gameSessionPda, isSigner: false, isWritable: true  },
      { pubkey: houseVaultPda,  isSigner: false, isWritable: true  },
      { pubkey: new PublicKey('11111111111111111111111111111111'), isSigner: false, isWritable: false },
    ],
    data: Buffer.from(buf),
  });
}

export async function buildCashoutIx(
  player: PublicKey,
): Promise<TransactionInstruction> {
  const disc = await getDiscriminator('cashout');
  const [houseVaultPda] = PublicKey.findProgramAddressSync([HOUSE_VAULT_SEED], PROGRAM_ID);
  const [gameSessionPda] = PublicKey.findProgramAddressSync(
    [GAME_SESSION_SEED, player.toBuffer()], PROGRAM_ID
  );

  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: player,         isSigner: true,  isWritable: true  },
      { pubkey: gameSessionPda, isSigner: false, isWritable: true  },
      { pubkey: houseVaultPda,  isSigner: false, isWritable: true  },
      { pubkey: new PublicKey('11111111111111111111111111111111'), isSigner: false, isWritable: false },
    ],
    data: Buffer.from(disc),
  });
}

export async function buildContinueToNextRoundIx(
  player: PublicKey,
): Promise<TransactionInstruction> {
  const disc = await getDiscriminator('continue_to_next_round');
  const [gameSessionPda] = PublicKey.findProgramAddressSync(
    [GAME_SESSION_SEED, player.toBuffer()], PROGRAM_ID
  );

  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: player,         isSigner: true,  isWritable: true  },
      { pubkey: gameSessionPda, isSigner: false, isWritable: true  },
    ],
    data: Buffer.from(disc),
  });
}

// ─── Check / fetch house vault ────────────────────────────────────────────────

export async function isHouseVaultInitialized(connection: Connection): Promise<boolean> {
  const [pda] = PublicKey.findProgramAddressSync([HOUSE_VAULT_SEED], PROGRAM_ID);
  try {
    const info = await connection.getAccountInfo(pda, 'confirmed');
    return !!(info && info.data.length > 8 && info.owner.equals(PROGRAM_ID));
  } catch {
    return false;
  }
}

export async function getHouseVaultBalance(connection: Connection): Promise<number> {
  const [pda] = PublicKey.findProgramAddressSync([HOUSE_VAULT_SEED], PROGRAM_ID);
  try {
    const lamports = await connection.getBalance(pda, 'confirmed');
    return lamports;
  } catch {
    return 0;
  }
}


// ─── Account deserialization ──────────────────────────────────────────────────

const STATE_MAP: GameStateKind[] = [
  'waitingForVrf', 'playing', 'roundWon', 'gameWon', 'lost', 'cashedOut', 'expired',
];

export interface ParsedGameSession {
  player: string;
  betAmount: number;
  targetNumber: number;
  currentRound: number;
  state: GameStateKind;
  cardLayout: number[];
  targetCardIndex: number;
  createdAt: number;
  timeoutAt: number;
}

export function parseGameSessionAccount(data: Buffer): ParsedGameSession {
  // Layout (after 8-byte discriminator):
  // player(32) + betAmount(8) + targetNumber(1) + currentRound(1) +
  // state(1) + cardLayout(3) + targetCardIndex(1) + entropySequence(8) +
  // bump(1) + createdAt(8) + timeoutAt(8)
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let offset = 8; // skip discriminator

  const player = new PublicKey(data.slice(offset, offset + 32)).toBase58();
  offset += 32;

  const betAmount = Number(view.getBigUint64(offset, true));
  offset += 8;

  const targetNumber = view.getUint8(offset++);
  const currentRound = view.getUint8(offset++);
  const stateIdx = view.getUint8(offset++);
  const state: GameStateKind = STATE_MAP[stateIdx] ?? 'expired';

  const cardLayout = [
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
  ];
  offset += 3;

  const targetCardIndex = view.getUint8(offset++);
  offset += 8; // entropySequence
  offset += 1; // bump

  const createdAt = Number(view.getBigInt64(offset, true));
  offset += 8;
  const timeoutAt = Number(view.getBigInt64(offset, true));

  return { player, betAmount, targetNumber, currentRound, state, cardLayout, targetCardIndex, createdAt, timeoutAt };
}

// ─── Fetch game session ───────────────────────────────────────────────────────

export async function fetchGameSession(
  connection: Connection,
  player: PublicKey,
): Promise<ParsedGameSession | null> {
  const [pda] = PublicKey.findProgramAddressSync(
    [GAME_SESSION_SEED, player.toBuffer()], PROGRAM_ID
  );
  try {
    const info = await connection.getAccountInfo(pda, 'confirmed');
    if (!info || info.data.length < 72) return null;
    return parseGameSessionAccount(info.data as unknown as Buffer);
  } catch {
    return null;
  }
}

// ─── Send transaction helper ──────────────────────────────────────────────────

import {
  Transaction,
  VersionedTransaction,
  SystemProgram as SolanaSystemProgram,
} from '@solana/web3.js';
import type { AnchorProvider } from '@coral-xyz/anchor';

export async function sendIx(
  provider: AnchorProvider,
  ix: TransactionInstruction,
): Promise<string> {
  const { connection, wallet } = provider;
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');

  const tx = new Transaction({
    feePayer: wallet.publicKey,
    blockhash,
    lastValidBlockHeight,
  });
  tx.add(ix);

  const signed = await wallet.signTransaction(tx as unknown as VersionedTransaction);
  const sig = await connection.sendRawTransaction(
    (signed as unknown as Transaction).serialize(),
    { skipPreflight: false, preflightCommitment: 'confirmed' }
  );
  await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, 'confirmed');
  return sig;
}

// ─── Fund house vault ───────────────────────────────────────────────────────
// Simple SystemProgram transfer to the vault PDA.
// The program reads house_vault.get_lamports() to check liquidity.

export function buildFundVaultIx(
  funder: PublicKey,
  lamports: number,
): TransactionInstruction {
  const [houseVaultPda] = PublicKey.findProgramAddressSync([HOUSE_VAULT_SEED], PROGRAM_ID);
  return SolanaSystemProgram.transfer({
    fromPubkey: funder,
    toPubkey: houseVaultPda,
    lamports,
  });
}

// Note: The Solana program generates randomness on-chain inside
// start_game and continue_to_next_round. No separate VRF instruction needed.
