import crypto from 'crypto';

// ─── Server Seed Generation ──────────────────────────────────────────────────

/**
 * Generates a cryptographically secure random server seed (32 bytes hex).
 */
export function generateServerSeed(): string {
  return crypto.randomBytes(32).toString('hex');
}

// ─── Commitment Hash ─────────────────────────────────────────────────────────

/**
 * Computes the commitment hash = SHA-256(serverSeed + clientSeed + nonce).
 * This is sent to the player BEFORE the game starts, proving the outcome
 * was determined before the player made their choice.
 */
export function computeCommitmentHash(
  serverSeed: string,
  clientSeed: string,
  nonce: number
): string {
  const data = `${serverSeed}:${clientSeed}:${nonce}`;
  return crypto.createHash('sha256').update(data).digest('hex');
}

// ─── Verification ────────────────────────────────────────────────────────────

/**
 * Verifies that a commitment hash matches the given seeds + nonce.
 * Used by both the backend (idempotent reveal) and the public verify endpoint.
 */
export function verifyCommitment(
  commitmentHash: string,
  serverSeed: string,
  clientSeed: string,
  nonce: number
): boolean {
  const computed = computeCommitmentHash(serverSeed, clientSeed, nonce);
  return computed === commitmentHash;
}

// ─── Winning Card Derivation ─────────────────────────────────────────────────

/**
 * Derives the winning card index (0, 1, or 2) from the committed seeds.
 * Uses HMAC-SHA256 to prevent length-extension attacks, then takes
 * the first 4 bytes as a uint32 and mods by 3.
 */
export function deriveWinningCard(
  serverSeed: string,
  clientSeed: string,
  nonce: number
): number {
  const hmac = crypto.createHmac('sha256', serverSeed);
  hmac.update(`${clientSeed}:${nonce}`);
  const hash = hmac.digest();

  // Use first 4 bytes as big-endian uint32
  const value = hash.readUInt32BE(0);
  return value % 3;
}
