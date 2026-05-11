import { useCallback, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import * as anchor from '@coral-xyz/anchor';
import { BN } from '@coral-xyz/anchor';
import { PublicKey, SystemProgram } from '@solana/web3.js';
import { useAnchorProvider } from './useAnchorProvider';
import { useGameSession } from './useGameSession';
import {
  PROGRAM_ID,
  getHouseVaultPda,
  getGameSessionPda,
  solToLamports,
  sleep,
} from '../utils/matka';
import matkaIdl from '../idl/matka.json';

type TxStatus = 'idle' | 'signing' | 'confirming' | 'polling' | 'done' | 'error';

export interface UseMatkaProgram {
  gameSession: ReturnType<typeof useGameSession>['gameSession'];
  isLoading: boolean;
  txStatus: TxStatus;
  txError: string | null;
  startGame: (betAmountSol: number, targetNumber: number) => Promise<void>;
  selectCard: (cardIndex: number) => Promise<void>;
  cashout: () => Promise<void>;
  continueToNextRound: () => Promise<void>;
  pollForVrf: () => Promise<void>;
  refreshSession: () => void;
}

export function useMatkaProgram(): UseMatkaProgram {
  const { publicKey } = useWallet();
  const provider = useAnchorProvider();
  const { gameSession, isLoading, refresh: refreshSession } = useGameSession();
  const [txStatus, setTxStatus] = useState<TxStatus>('idle');
  const [txError, setTxError] = useState<string | null>(null);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const getProgram = useCallback((): anchor.Program<any> | null => {
    if (!provider) return null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return new anchor.Program(matkaIdl as any, provider);
  }, [provider]);

  // ─── startGame ─────────────────────────────────────────────────────────────
  const startGame = useCallback(async (betAmountSol: number, targetNumber: number) => {
    if (!publicKey || !provider) throw new Error('Wallet not connected');
    const program = getProgram();
    if (!program) throw new Error('Program not available');

    setTxStatus('signing');
    setTxError(null);

    try {
      const [houseVaultPda] = getHouseVaultPda();
      const [gameSessionPda] = getGameSessionPda(publicKey);
      const betLamports = solToLamports(betAmountSol);

      setTxStatus('confirming');
      const tx = await program.methods
        .startGame(new BN(betLamports), targetNumber)
        .accounts({
          player: publicKey,
          houseVault: houseVaultPda,
          gameSession: gameSessionPda,
          systemProgram: SystemProgram.programId,
        } as Record<string, PublicKey>)
        .rpc({ commitment: 'confirmed' });

      console.log('startGame tx:', tx);
      setTxStatus('polling');

      // Poll for VRF fulfillment automatically
      await pollForVrf();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setTxError(msg);
      setTxStatus('error');
      throw e;
    }
  }, [publicKey, provider, getProgram]);

  // ─── pollForVrf ────────────────────────────────────────────────────────────
  const pollForVrf = useCallback(async () => {
    if (!publicKey || !provider) return;
    const program = getProgram();
    if (!program) return;

    const [gameSessionPda] = getGameSessionPda(publicKey);
    setTxStatus('polling');

    for (let i = 0; i < 20; i++) {
      await sleep(500);
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const session = await (program.account as any).gameSession.fetch(gameSessionPda);
        const stateKey = Object.keys(session.state)[0];
        if (stateKey !== 'waitingForVrf') {
          refreshSession();
          setTxStatus('done');
          return;
        }
      } catch { /* account not yet available */ }
    }

    setTxError('VRF timeout — please try refreshing');
    setTxStatus('error');
  }, [publicKey, provider, getProgram, refreshSession]);

  // ─── selectCard ────────────────────────────────────────────────────────────
  const selectCard = useCallback(async (cardIndex: number) => {
    if (!publicKey || !provider) throw new Error('Wallet not connected');
    const program = getProgram();
    if (!program) throw new Error('Program not available');

    setTxStatus('signing');
    setTxError(null);

    try {
      const [houseVaultPda] = getHouseVaultPda();
      const [gameSessionPda] = getGameSessionPda(publicKey);

      setTxStatus('confirming');
      const tx = await program.methods
        .selectCard(cardIndex)
        .accounts({
          player: publicKey,
          gameSession: gameSessionPda,
          houseVault: houseVaultPda,
          systemProgram: SystemProgram.programId,
        } as Record<string, PublicKey>)
        .rpc({ commitment: 'confirmed' });

      console.log('selectCard tx:', tx);
      refreshSession();
      setTxStatus('done');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setTxError(msg);
      setTxStatus('error');
      throw e;
    }
  }, [publicKey, provider, getProgram, refreshSession]);

  // ─── cashout ───────────────────────────────────────────────────────────────
  const cashout = useCallback(async () => {
    if (!publicKey || !provider) throw new Error('Wallet not connected');
    const program = getProgram();
    if (!program) throw new Error('Program not available');

    setTxStatus('signing');
    setTxError(null);

    try {
      const [houseVaultPda] = getHouseVaultPda();
      const [gameSessionPda] = getGameSessionPda(publicKey);

      setTxStatus('confirming');
      const tx = await program.methods
        .cashout()
        .accounts({
          player: publicKey,
          gameSession: gameSessionPda,
          houseVault: houseVaultPda,
          systemProgram: SystemProgram.programId,
        } as Record<string, PublicKey>)
        .rpc({ commitment: 'confirmed' });

      console.log('cashout tx:', tx);
      refreshSession();
      setTxStatus('done');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setTxError(msg);
      setTxStatus('error');
      throw e;
    }
  }, [publicKey, provider, getProgram, refreshSession]);

  // ─── continueToNextRound ───────────────────────────────────────────────────
  const continueToNextRound = useCallback(async () => {
    if (!publicKey || !provider) throw new Error('Wallet not connected');
    const program = getProgram();
    if (!program) throw new Error('Program not available');

    setTxStatus('signing');
    setTxError(null);

    try {
      const [gameSessionPda] = getGameSessionPda(publicKey);

      setTxStatus('confirming');
      const tx = await program.methods
        .continueToNextRound()
        .accounts({
          player: publicKey,
          gameSession: gameSessionPda,
        } as Record<string, PublicKey>)
        .rpc({ commitment: 'confirmed' });

      console.log('continueToNextRound tx:', tx);
      setTxStatus('polling');

      // After continuing, wait for new VRF
      await pollForVrf();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setTxError(msg);
      setTxStatus('error');
      throw e;
    }
  }, [publicKey, provider, getProgram, pollForVrf]);

  return {
    gameSession,
    isLoading,
    txStatus,
    txError,
    startGame,
    selectCard,
    cashout,
    continueToNextRound,
    pollForVrf,
    refreshSession,
  };
}
