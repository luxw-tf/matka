import { useEffect, useState, useCallback } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { LAMPORTS_PER_SOL } from '@solana/web3.js';

/**
 * Returns the connected wallet's SOL balance in SOL (float),
 * and refreshes it on every account change.
 */
export function useSolBalance(): { balance: number; refresh: () => void } {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const [balance, setBalance] = useState<number>(0);

  const refresh = useCallback(async () => {
    if (!publicKey) { setBalance(0); return; }
    try {
      const lamports = await connection.getBalance(publicKey);
      setBalance(lamports / LAMPORTS_PER_SOL);
    } catch {
      // silently ignore RPC errors during polling
    }
  }, [connection, publicKey]);

  useEffect(() => {
    refresh();
    if (!publicKey) return;

    // Subscribe to account changes for real-time balance updates
    const id = connection.onAccountChange(
      publicKey,
      (accountInfo) => {
        setBalance(accountInfo.lamports / LAMPORTS_PER_SOL);
      },
      'confirmed'
    );

    return () => { connection.removeAccountChangeListener(id); };
  }, [connection, publicKey, refresh]);

  return { balance, refresh };
}
