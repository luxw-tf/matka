/**
 * anchor-manual.ts
 *
 * Manual Borsh serialization for the Matka Escrow program.
 * Instructions:
 *   - initialize_house  (authority, houseVault, systemProgram)
 *   - deposit           (player, houseVault, systemProgram)  args: amount u64
 *   - withdraw          (authority, houseVault, player)       args: amount u64
 */

import {
  PublicKey,
  TransactionInstruction,
  Connection,
  Transaction,
  VersionedTransaction,
  SystemProgram,
} from '@solana/web3.js';
import type { AnchorProvider } from '@coral-xyz/anchor';
import { PROGRAM_ID, HOUSE_VAULT_SEED } from './matka';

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

function writeu64(buf: DataView, offset: number, v: bigint): number {
  buf.setBigUint64(offset, v, true); // little-endian
  return offset + 8;
}

// ─── Build Instructions ───────────────────────────────────────────────────────

export async function buildInitializeHouseIx(
  authority: PublicKey,
): Promise<TransactionInstruction> {
  const disc = await getDiscriminator('initialize_house');
  const [houseVaultPda] = PublicKey.findProgramAddressSync([HOUSE_VAULT_SEED], PROGRAM_ID);

  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: authority,     isSigner: true,  isWritable: true  },
      { pubkey: houseVaultPda, isSigner: false, isWritable: true  },
      { pubkey: new PublicKey('11111111111111111111111111111111'), isSigner: false, isWritable: false },
    ],
    data: Buffer.from(disc),
  });
}

export async function buildDepositIx(
  player: PublicKey,
  amountLamports: bigint,
): Promise<TransactionInstruction> {
  const disc = await getDiscriminator('deposit');
  const [houseVaultPda] = PublicKey.findProgramAddressSync([HOUSE_VAULT_SEED], PROGRAM_ID);

  // disc(8) + u64(8) = 16 bytes
  const buf = new ArrayBuffer(16);
  const view = new DataView(buf);
  disc.forEach((b, i) => view.setUint8(i, b));
  writeu64(view, 8, amountLamports);

  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: player,        isSigner: true,  isWritable: true  },
      { pubkey: houseVaultPda, isSigner: false, isWritable: true  },
      { pubkey: new PublicKey('11111111111111111111111111111111'), isSigner: false, isWritable: false },
    ],
    data: Buffer.from(buf),
  });
}

export async function buildWithdrawIx(
  authority: PublicKey,
  player: PublicKey,
  amountLamports: bigint,
): Promise<TransactionInstruction> {
  const disc = await getDiscriminator('withdraw');
  const [houseVaultPda] = PublicKey.findProgramAddressSync([HOUSE_VAULT_SEED], PROGRAM_ID);

  // disc(8) + u64(8) = 16 bytes
  const buf = new ArrayBuffer(16);
  const view = new DataView(buf);
  disc.forEach((b, i) => view.setUint8(i, b));
  writeu64(view, 8, amountLamports);

  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: authority,     isSigner: true,  isWritable: true  },
      { pubkey: houseVaultPda, isSigner: false, isWritable: true  },
      { pubkey: player,        isSigner: false, isWritable: true  },
    ],
    data: Buffer.from(buf),
  });
}

// ─── House Vault Helpers ──────────────────────────────────────────────────────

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
    return await connection.getBalance(pda, 'confirmed');
  } catch {
    return 0;
  }
}

// ─── Send Transaction Helper ──────────────────────────────────────────────────

export async function sendIx(
  provider: AnchorProvider,
  ix: TransactionInstruction,
): Promise<string> {
  const { connection, wallet } = provider;
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');

  const tx = new Transaction({ feePayer: wallet.publicKey, blockhash, lastValidBlockHeight });
  tx.add(ix);

  const signed = await wallet.signTransaction(tx as unknown as VersionedTransaction);
  const sig = await connection.sendRawTransaction(
    (signed as unknown as Transaction).serialize(),
    { skipPreflight: false, preflightCommitment: 'confirmed' }
  );
  await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, 'confirmed');
  return sig;
}
