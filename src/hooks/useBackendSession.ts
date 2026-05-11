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
 * useBackendSession manages the secure backend round lifecycle.
 *
 * Key design decisions to avoid re-render loops:
 * - jwtToken stored in a ref (not state) since it's only used in async fns
 * - nonce stored in a ref as the source-of-truth (state copy for display only)
 * - All async functions are stable (no state in deps; refs provide live values)
 */
export function useBackendSession(walletPubkey: string | null) {
  const [state, setState] = useState<BackendSessionState>(INITIAL_STATE);

  // Use refs for values consumed only in async callbacks — prevents stale closures
  // without adding them to useCallback deps (which would recreate fns every render)
  const jwtTokenRef = useRef<string | null>(null);
  const nonceRef = useRef<number>(0);
  const roundIdRef = useRef<string | null>(null);

  const nextNonce = useCallback((): number => {
    nonceRef.current += 1;
    return nonceRef.current;
  }, []);

  // ─── Authenticate ──────────────────────────────────────────────────────────

  const authenticate = useCallback(async (): Promise<string> => {
    if (!walletPubkey) throw new Error('Wallet not connected');

    // Re-use cached token if present
    if (jwtTokenRef.current) return jwtTokenRef.current;

    const token = await fetchToken(walletPubkey);
    jwtTokenRef.current = token;
    setState((s) => ({ ...s, jwtToken: token }));
    return token;
  }, [walletPubkey]); // walletPubkey is stable string or null

  // ─── Start Round ───────────────────────────────────────────────────────────

  const startRound = useCallback(async (): Promise<string> => {
    if (!walletPubkey) throw new Error('Wallet not connected');

    const token = await authenticate();

    const clientSeed = [
      walletPubkey.slice(0, 8),
      Date.now().toString(36),
      Math.random().toString(36).slice(2),
    ].join('-');

    const nonce = nextNonce();
    const round = await apiStartRound(clientSeed, nonce, token);

    roundIdRef.current = round.roundId;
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
    const roundId = roundIdRef.current;
    const token = jwtTokenRef.current;
    if (!roundId || !token) throw new Error('No active round or token');
    if (selectedCard < 0 || selectedCard > 2) throw new Error('Card index must be 0-2');

    const nonce = nextNonce();
    await apiLockRound(roundId, selectedCard, nonce, token);

    setState((s) => ({ ...s, roundStatus: 'locked' }));
  }, [nextNonce]);

  // ─── Reveal Card ───────────────────────────────────────────────────────────

  const revealCard = useCallback(async (): Promise<RevealResult> => {
    const roundId = roundIdRef.current;
    const token = jwtTokenRef.current;
    if (!roundId || !token) throw new Error('No active round or token');

    setState((s) => ({ ...s, revealStatus: 'pending' }));

    try {
      const nonce = nextNonce();
      const result = await apiReveal(roundId, nonce, token);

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
  }, [nextNonce]);

  // ─── Verify Fairness ───────────────────────────────────────────────────────

  const verifyFairness = useCallback(async (): Promise<VerificationResult> => {
    const roundId = roundIdRef.current;
    if (!roundId) throw new Error('No round to verify');

    const result = await apiVerifyRound(roundId);
    setState((s) => ({ ...s, verificationResult: result }));
    return result;
  }, []);

  // ─── Reset (between rounds) ────────────────────────────────────────────────

  const resetRound = useCallback(() => {
    roundIdRef.current = null;
    setState((s) => ({
      ...INITIAL_STATE,
      jwtToken: s.jwtToken,   // preserve token across rounds
      nonce: nonceRef.current, // preserve nonce (must keep incrementing)
    }));
  }, []);

  return {
    // State for display
    roundId: state.roundId,
    commitmentHash: state.commitmentHash,
    roundStatus: state.roundStatus,
    revealStatus: state.revealStatus,
    revealResult: state.revealResult,
    verificationResult: state.verificationResult,
    jwtToken: state.jwtToken,
    nonce: state.nonce,
    // Actions (stable refs — safe to use in other useCallbacks)
    authenticate,
    startRound,
    lockCard,
    revealCard,
    verifyFairness,
    resetRound,
  };
}
