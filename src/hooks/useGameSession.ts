import { useEffect, useState, useCallback } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { getGameSessionPda } from '../utils/matka';
import { fetchGameSession, parseGameSessionAccount } from '../utils/anchor-manual';
import type { ParsedGameSession } from '../utils/anchor-manual';

// Re-export for use in App.tsx
export type GameSessionData = ParsedGameSession;

/**
 * Fetches and subscribes to the player's GameSession PDA.
 * Uses raw account data parsing (no Anchor Program class) to avoid IDL version issues.
 */
export function useGameSession() {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const [gameSession, setGameSession] = useState<GameSessionData | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!publicKey) { setGameSession(null); return; }
    setIsLoading(true);
    try {
      const session = await fetchGameSession(connection, publicKey);
      setGameSession(session);
    } catch {
      setGameSession(null);
    } finally {
      setIsLoading(false);
    }
  }, [publicKey, connection]);

  useEffect(() => {
    refresh();
    if (!publicKey) return;

    const [pda] = getGameSessionPda(publicKey);

    // Subscribe to account changes for instant UI updates
    const subId = connection.onAccountChange(
      pda,
      (accountInfo) => {
        try {
          if (accountInfo.data.length >= 72) {
            const parsed = parseGameSessionAccount(Buffer.from(accountInfo.data));
            setGameSession(parsed);
          }
        } catch {
          // If direct parse fails, fall back to full fetch
          refresh();
        }
      },
      'confirmed',
    );

    return () => { connection.removeAccountChangeListener(subId); };
  }, [connection, publicKey, refresh]);

  return { gameSession, isLoading, refresh };
}
