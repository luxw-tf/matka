export type RoundStatus = 'created' | 'locked' | 'revealed' | 'expired';

export interface BackendRound {
  id: string;
  userId: string;
  serverSeed: string;
  commitmentHash: string;
  clientSeed: string | null;
  nonce: number;
  selectedCard: number | null;
  winningCard: number | null;
  status: RoundStatus;
  createdAt: string;
  revealedAt: string | null;
}

export interface RevealResult {
  roundId: string;
  serverSeed: string;
  clientSeed: string;
  nonce: number;
  commitmentHash: string;
  winningCard: number;
  selectedCard: number;
  correct: boolean;
  verified: boolean;
  status: 'revealed';
}

export interface VerificationResult {
  roundId: string;
  verified: boolean;
  computedHash: string;
  storedHash: string;
  winningCard: number;
}
