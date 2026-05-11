import { useCallback, useState, useRef, useEffect } from 'react';
import { useWallet, useConnection } from '@solana/wallet-adapter-react';
import { useAnchorProvider } from './useAnchorProvider';
import { useGameSession } from './useGameSession';
import { useBackendSession } from './useBackendSession';
import { solToLamports, sleep } from '../utils/matka';
import {
  buildStartGameIx,
  buildSelectCardIx,
  buildCashoutIx,
  buildContinueToNextRoundIx,
  buildInitializeHouseIx,
  buildFundVaultIx,
  isHouseVaultInitialized,
  getHouseVaultBalance,
  sendIx,
  fetchGameSession,
} from '../utils/anchor-manual';

type TxStatus = 'idle' | 'signing' | 'confirming' | 'polling' | 'done' | 'error';

export interface UseMatkaProgram {
  gameSession: ReturnType<typeof useGameSession>['gameSession'];
  isLoading: boolean;
  houseVaultReady: boolean;
  vaultBalance: number;          // lamports
  checkingVault: boolean;
  txStatus: TxStatus;
  txError: string | null;
  commitmentHash: string | null;
  revealStatus: string;
  initializeHouse: () => Promise<void>;
  fundHouseVault: (lamports: number) => Promise<void>;
  startGame: (betAmountSol: number, targetNumber: number) => Promise<void>;
  selectCard: (cardIndex: number) => Promise<void>;
  cashout: () => Promise<void>;
  continueToNextRound: () => Promise<void>;
  pollForVrf: () => Promise<void>;
  refreshSession: () => void;
  clearError: () => void;
}

export function useMatkaProgram(): UseMatkaProgram {
  const { publicKey } = useWallet();
  const { connection } = useConnection();
  const provider = useAnchorProvider();
  const { gameSession, isLoading, refresh: refreshSession } = useGameSession();
  const [txStatus, setTxStatus] = useState<TxStatus>('idle');
  const [txError, setTxError] = useState<string | null>(null);
  const [houseVaultReady, setHouseVaultReady] = useState(false);
  const [vaultBalance, setVaultBalance] = useState(0);
  const [checkingVault, setCheckingVault] = useState(true);

  // Check vault on load and after each tx
  const checkVault = useCallback(async () => {
    setCheckingVault(true);
    const [ready, balance] = await Promise.all([
      isHouseVaultInitialized(connection),
      getHouseVaultBalance(connection),
    ]);
    setHouseVaultReady(ready);
    setVaultBalance(balance);
    setCheckingVault(false);
  }, [connection]);

  useEffect(() => { checkVault(); }, [checkVault]);

  // ─── Backend (optional — gracefully degrades) ─────────────────────────────
  const backend = useBackendSession(publicKey?.toBase58() ?? null);
  const backendRef = useRef(backend);
  useEffect(() => { backendRef.current = backend; });

  const tryBackend = useCallback(async (fn: () => Promise<unknown>) => {
    try { await fn(); }
    catch (e) { console.warn('[backend] Non-critical (game continues on-chain):', e); }
  }, []);

  // ─── fundHouseVault ─────────────────────────────────────────────────────────
  const fundHouseVault = useCallback(async (lamports: number) => {
    if (!publicKey || !provider) throw new Error('Wallet not connected');
    setTxStatus('confirming');
    setTxError(null);
    try {
      const ix = buildFundVaultIx(publicKey, lamports);
      const sig = await sendIx(provider, ix);
      console.log('fundVault tx:', sig);
      await checkVault();
      setTxStatus('done');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setTxError(msg);
      setTxStatus('error');
      throw e;
    }
  }, [publicKey, provider, checkVault]);

  // ─── initializeHouse ───────────────────────────────────────────────────────
  const initializeHouse = useCallback(async () => {
    if (!publicKey || !provider) throw new Error('Wallet not connected');
    setTxStatus('confirming');
    setTxError(null);
    try {
      const ix = await buildInitializeHouseIx(publicKey);
      const sig = await sendIx(provider, ix);
      console.log('initializeHouse tx:', sig);
      await checkVault();
      setTxStatus('done');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setTxError(msg);
      setTxStatus('error');
      throw e;
    }
  }, [publicKey, provider, checkVault]);

  // ─── pollForVrf ────────────────────────────────────────────────────────────
  // Our contract resolves randomness in-tx — poll until account shows Playing.
  const pollForVrf = useCallback(async () => {
    if (!publicKey) return;
    setTxStatus('polling');

    for (let i = 0; i < 12; i++) {
      await sleep(400);
      const session = await fetchGameSession(connection, publicKey);
      if (session && session.state !== 'waitingForVrf') {
        refreshSession();
        setTxStatus('done');
        return;
      }
    }
    // Fallback — tx confirmed, force refresh
    refreshSession();
    setTxStatus('done');
  }, [publicKey, connection, refreshSession]);

  // ─── startGame ─────────────────────────────────────────────────────────────
  const startGame = useCallback(async (betAmountSol: number, targetNumber: number) => {
    if (!publicKey || !provider) throw new Error('Wallet not connected');

    setTxStatus('signing');
    setTxError(null);

    try {
      await tryBackend(async () => {
        await backendRef.current.authenticate();
        await backendRef.current.startRound();
      });

      setTxStatus('confirming');
      const ix = await buildStartGameIx(publicKey, BigInt(solToLamports(betAmountSol)), targetNumber);
      const sig = await sendIx(provider, ix);
      console.log('startGame tx:', sig);

      // Randomness is resolved on-chain inside start_game — poll until Playing
      await pollForVrf();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setTxError(msg);
      setTxStatus('error');
      throw e;
    }
  }, [publicKey, provider, pollForVrf, tryBackend]);

  // ─── selectCard ────────────────────────────────────────────────────────────
  const selectCard = useCallback(async (cardIndex: number) => {
    if (!publicKey || !provider) throw new Error('Wallet not connected');

    setTxStatus('signing');
    setTxError(null);

    try {
      await tryBackend(() => backendRef.current.lockCard(cardIndex));

      setTxStatus('confirming');
      const ix = await buildSelectCardIx(publicKey, cardIndex);
      const sig = await sendIx(provider, ix);
      console.log('selectCard tx:', sig);

      await tryBackend(() => backendRef.current.revealCard());

      refreshSession();
      setTxStatus('done');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setTxError(msg);
      setTxStatus('error');
      throw e;
    }
  }, [publicKey, provider, refreshSession, tryBackend]);

  // ─── cashout ───────────────────────────────────────────────────────────────
  const cashout = useCallback(async () => {
    if (!publicKey || !provider) throw new Error('Wallet not connected');

    setTxStatus('signing');
    setTxError(null);

    try {
      setTxStatus('confirming');
      const ix = await buildCashoutIx(publicKey);
      const sig = await sendIx(provider, ix);
      console.log('cashout tx:', sig);
      refreshSession();
      setTxStatus('done');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setTxError(msg);
      setTxStatus('error');
      throw e;
    }
  }, [publicKey, provider, refreshSession]);

  // ─── continueToNextRound ───────────────────────────────────────────────────
  const continueToNextRound = useCallback(async () => {
    if (!publicKey || !provider) throw new Error('Wallet not connected');

    setTxStatus('signing');
    setTxError(null);

    try {
      await tryBackend(async () => {
        backendRef.current.resetRound();
        await backendRef.current.startRound();
      });

      setTxStatus('confirming');
      const ix = await buildContinueToNextRoundIx(publicKey);
      const sig = await sendIx(provider, ix);
      console.log('continueToNextRound tx:', sig);

      // Randomness is resolved on-chain inside continue_to_next_round — poll until Playing
      await pollForVrf();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setTxError(msg);
      setTxStatus('error');
      throw e;
    }
  }, [publicKey, provider, pollForVrf, tryBackend]);

  return {
    gameSession,
    isLoading,
    houseVaultReady,
    vaultBalance,
    checkingVault,
    txStatus,
    txError,
    commitmentHash: backend.commitmentHash,
    revealStatus: backend.revealStatus,
    initializeHouse,
    fundHouseVault,
    startGame,
    selectCard,
    cashout,
    continueToNextRound,
    pollForVrf,
    refreshSession,
    clearError: () => { setTxError(null); setTxStatus('idle'); },
  };
}
