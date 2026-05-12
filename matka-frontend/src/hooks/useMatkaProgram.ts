import { useCallback, useState, useEffect } from 'react';
import { useWallet, useConnection } from '@solana/wallet-adapter-react';
import { useAnchorProvider } from './useAnchorProvider';
import { solToLamports } from '../utils/matka';
import {
  buildInitializeHouseIx,
  buildDepositIx,
  buildWithdrawIx,
  isHouseVaultInitialized,
  getHouseVaultBalance,
  sendIx,
} from '../utils/anchor-manual';

type TxStatus = 'idle' | 'signing' | 'confirming' | 'done' | 'error';

export interface UseMatkaProgram {
  houseVaultReady: boolean;
  vaultBalance: number;         // lamports
  checkingVault: boolean;
  txStatus: TxStatus;
  txError: string | null;
  initializeHouse: () => Promise<void>;
  deposit: (amountSol: number) => Promise<void>;
  withdraw: (amountSol: number, playerAddress: string) => Promise<void>;
  clearError: () => void;
}

export function useMatkaProgram(): UseMatkaProgram {
  const { publicKey } = useWallet();
  const { connection } = useConnection();
  const provider = useAnchorProvider();

  const [txStatus, setTxStatus] = useState<TxStatus>('idle');
  const [txError, setTxError] = useState<string | null>(null);
  const [houseVaultReady, setHouseVaultReady] = useState(false);
  const [vaultBalance, setVaultBalance] = useState(0);
  const [checkingVault, setCheckingVault] = useState(true);

  // ─── Check vault on mount and after each tx ──────────────────────────────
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

  // ─── initializeHouse ─────────────────────────────────────────────────────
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

  // ─── deposit (player → vault, signed by player) ──────────────────────────
  const deposit = useCallback(async (amountSol: number) => {
    if (!publicKey || !provider) throw new Error('Wallet not connected');
    setTxStatus('signing');
    setTxError(null);
    try {
      setTxStatus('confirming');
      const ix = await buildDepositIx(publicKey, BigInt(solToLamports(amountSol)));
      const sig = await sendIx(provider, ix);
      console.log('deposit tx:', sig);
      await checkVault();
      setTxStatus('done');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setTxError(msg);
      setTxStatus('error');
      throw e;
    }
  }, [publicKey, provider, checkVault]);

  // ─── withdraw (vault → player, signed by authority/backend wallet) ────────
  const withdraw = useCallback(async (amountSol: number, playerAddress: string) => {
    if (!publicKey || !provider) throw new Error('Wallet not connected');
    setTxStatus('signing');
    setTxError(null);
    try {
      const { PublicKey } = await import('@solana/web3.js');
      const playerPubkey = new PublicKey(playerAddress);
      setTxStatus('confirming');
      const ix = await buildWithdrawIx(publicKey, playerPubkey, BigInt(solToLamports(amountSol)));
      const sig = await sendIx(provider, ix);
      console.log('withdraw tx:', sig);
      await checkVault();
      setTxStatus('done');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setTxError(msg);
      setTxStatus('error');
      throw e;
    }
  }, [publicKey, provider, checkVault]);

  return {
    houseVaultReady,
    vaultBalance,
    checkingVault,
    txStatus,
    txError,
    initializeHouse,
    deposit,
    withdraw,
    clearError: () => { setTxError(null); setTxStatus('idle'); },
  };
}
