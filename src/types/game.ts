// ─── Shared game types for the frontend ───────────────────────────────────────

export type RoundStatus = 'created' | 'locked' | 'revealed' | 'expired';

export type RevealStatus = 'idle' | 'pending' | 'completed' | 'error';

export interface BackendRound {
  roundId: string;
  commitmentHash: string;
  status: RoundStatus;
}

export interface RevealResult {
  roundId: string;
  serverSeed: string;
  clientSeed: string;
  nonce: number;
  commitmentHash: string;
  winningCard: number;   // 0 | 1 | 2
  selectedCard: number;  // 0 | 1 | 2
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

// ─── WebSocket event types ────────────────────────────────────────────────────

export type WsEventType =
  | 'round_created'
  | 'round_locked'
  | 'reveal_started'
  | 'reveal_completed'
  | 'error';

export interface WsEvent<T = unknown> {
  type: WsEventType;
  payload: T;
  timestamp: number;
}

export interface WsRevealCompletedPayload {
  roundId: string;
  userId: string;
  correct: boolean;
  winningCard: number;
  selectedCard: number;
  serverSeed: string;
  commitmentHash: string;
}

// ─── Backend session state ────────────────────────────────────────────────────

export interface BackendSessionState {
  // Round lifecycle
  roundId: string | null;
  commitmentHash: string | null;
  roundStatus: RoundStatus | null;

  // Reveal
  revealStatus: RevealStatus;
  revealResult: RevealResult | null;

  // Verification (provably fair)
  verificationResult: VerificationResult | null;

  // JWT (in-memory only, never persisted to localStorage)
  jwtToken: string | null;

  // Nonce (monotonically increasing per session)
  nonce: number;
}
