// ─── Shared TypeScript types ──────────────────────────────────────────────────

export type RoundStatus = 'created' | 'locked' | 'revealed' | 'expired';

export interface Round {
  id: string;
  userId: string;          // wallet pubkey
  serverSeed: string;      // hex, kept secret until after lock
  commitmentHash: string;  // sha256(serverSeed + clientSeed + nonce)
  clientSeed: string | null;
  nonce: number;
  selectedCard: number | null;  // 0 | 1 | 2
  winningCard: number | null;   // 0 | 1 | 2, revealed after lock
  status: RoundStatus;
  createdAt: string;       // ISO
  revealedAt: string | null;
}

export interface StartRoundRequest {
  walletPubkey: string;
  clientSeed: string;   // player-provided entropy contribution
  nonce: number;
}

export interface StartRoundResponse {
  roundId: string;
  commitmentHash: string;
  status: 'created';
}

export interface LockRoundRequest {
  roundId: string;
  selectedCard: number;  // 0 | 1 | 2
}

export interface LockRoundResponse {
  roundId: string;
  status: 'locked';
  locked: true;
}

export interface RevealRequest {
  roundId: string;
}

export interface RevealResponse {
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

export interface VerifyResponse {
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

export interface WsRoundCreatedPayload {
  roundId: string;
  commitmentHash: string;
  userId: string;
}

export interface WsRoundLockedPayload {
  roundId: string;
  userId: string;
}

export interface WsRevealStartedPayload {
  roundId: string;
  userId: string;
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

// ─── JWT Payload ──────────────────────────────────────────────────────────────

export interface JwtPayload {
  sub: string;   // walletPubkey
  iat: number;
  exp: number;
}

// ─── API Error ────────────────────────────────────────────────────────────────

export interface ApiError {
  error: string;
  code: string;
  statusCode: number;
}
