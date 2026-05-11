import { useState, useCallback, useRef } from 'react';
import {
  fetchToken,
  apiStartRound,
  apiLockRound,
  apiReveal,
  apiVerifyRound,
} from '../api/client';
import type {
  BackendSessionState,
  RevealResult,
  VerificationResult,
} from '../types/game';

const INITIAL_STATE: BackendSessionState = {
  roundId: null,
  commitmentHash: null,
  roundStatus: null,
  revealStatus: 'idle',
  revealResult: null,
  verificationResult: null,
  jwtToken: null,
  nonce: 0,
};

/**
 * useBackendSession manages the secure backend round lifecycle:
 *   1. authenticate() — fetches a JWT for the wallet
 *   2. startRound()   — creates a round, gets commitmentHash
 *   3. lockCard()     — records selectedCard BEFORE Anchor tx
 *   4. revealCard()   — reveals serverSeed, gets winningCard AFTER Anchor tx
 *   5. verifyFairness() — provably-fair verification anyone can run
 */
export function useBackendSession(walletPubkey: string | null) {
  const [state, setState] = useState<BackendSessionState>(INITIAL_STATE);
  const nonceRef = useRef(0); // source of truth for nonce (avoids stale closure)

  const nextNonce = useCallback((): number => {
    nonceRef.current += 1;
    setState((s) => ({ ...s, nonce: nonceRef.current }));
    return nonceRef.current;
  }, []);

  // ─── Authenticate ──────────────────────────────────────────────────────────

  const authenticate = useCallback(async (): Promise<string> => {
    if (!walletPubkey) throw new Error('Wallet not connected');

    // Re-use existing token if still valid (simple check: token exists)
    if (state.jwtToken) return state.jwtToken;

    const token = await fetchToken(walletPubkey);
    setState((s) => ({ ...s, jwtToken: token }));
    return token;
  }, [walletPubkey, state.jwtToken]);

  // ─── Start Round ───────────────────────────────────────────────────────────

  const startRound = useCallback(async (): Promise<string> => {
    if (!walletPubkey) throw new Error('Wallet not connected');

    const token = await authenticate();

    // Client seed: combine wallet pubkey + timestamp + random bytes for player entropy
    const clientSeed = [
      walletPubkey.slice(0, 8),
      Date.now().toString(36),
      Math.random().toString(36).slice(2),
    ].join('-');

    const nonce = nextNonce();
    const round = await apiStartRound(clientSeed, nonce, token);

    setState((s) => ({
      ...s,
      roundId: round.roundId,
      commitmentHash: round.commitmentHash,
      roundStatus: 'created',
      revealStatus: 'idle',
      revealResult: null,
      verificationResult: null,
    }));

    return round.roundId;
  }, [walletPubkey, authenticate, nextNonce]);

  // ─── Lock Card ─────────────────────────────────────────────────────────────

  const lockCard = useCallback(async (selectedCard: number): Promise<void> => {
    const { roundId, jwtToken } = state;
    if (!roundId || !jwtToken) throw new Error('No active round or token');
    if (selectedCard < 0 || selectedCard > 2) throw new Error('Card index must be 0-2');

    const nonce = nextNonce();
    await apiLockRound(roundId, selectedCard, nonce, jwtToken);

    setState((s) => ({ ...s, roundStatus: 'locked' }));
  }, [state, nextNonce]);

  // ─── Reveal Card ───────────────────────────────────────────────────────────

  const revealCard = useCallback(async (): Promise<RevealResult> => {
    const { roundId, jwtToken } = state;
    if (!roundId || !jwtToken) throw new Error('No active round or token');

    setState((s) => ({ ...s, revealStatus: 'pending' }));

    try {
      const nonce = nextNonce();
      const result = await apiReveal(roundId, nonce, jwtToken);

      setState((s) => ({
        ...s,
        revealStatus: 'completed',
        revealResult: result,
        roundStatus: 'revealed',
      }));

      return result;
    } catch (err) {
      setState((s) => ({ ...s, revealStatus: 'error' }));
      throw err;
    }
  }, [state, nextNonce]);

  // ─── Verify Fairness ───────────────────────────────────────────────────────

  const verifyFairness = useCallback(async (): Promise<VerificationResult> => {
    const { roundId } = state;
    if (!roundId) throw new Error('No round to verify');

    const result = await apiVerifyRound(roundId);
    setState((s) => ({ ...s, verificationResult: result }));
    return result;
  }, [state]);

  // ─── Reset ────────────────────────────────────────────────────────────────

  const resetRound = useCallback(() => {
    setState((s) => ({
      ...INITIAL_STATE,
      jwtToken: s.jwtToken, // preserve token across rounds
      nonce: s.nonce,       // preserve nonce (must keep incrementing)
    }));
  }, []);

  return {
    ...state,
    authenticate,
    startRound,
    lockCard,
    revealCard,
    verifyFairness,
    resetRound,
  };
}
