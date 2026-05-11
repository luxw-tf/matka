import { useEffect, useState, useCallback } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { useAnchorProvider } from './useAnchorProvider';
import * as anchor from '@coral-xyz/anchor';
import { getGameSessionPda, parseGameState, GameStateKind, OnChainGameSession } from '../utils/matka';
import matkaIdl from '../idl/matka.json';
import { PROGRAM_ID } from '../utils/matka';

export interface GameSessionData {
  player: string;
  betAmount: number;           // lamports
  targetNumber: number;
  currentRound: number;
  state: GameStateKind;
  cardLayout: number[];        // [num0, num1, num2]
  targetCardIndex: number;
  createdAt: number;
  timeoutAt: number;
}

/**
 * Fetches and subscribes to the player's GameSession PDA.
 * Returns null if the account doesn't exist yet.
 */
export function useGameSession() {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const provider = useAnchorProvider();
  const [gameSession, setGameSession] = useState<GameSessionData | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const parse = useCallback((raw: OnChainGameSession): GameSessionData => ({
    player: raw.player.toBase58(),
    betAmount: raw.betAmount.toNumber(),
    targetNumber: raw.targetNumber,
    currentRound: raw.currentRound,
    state: parseGameState(raw.state as Record<string, unknown>),
    cardLayout: raw.cardLayout,
    targetCardIndex: raw.targetCardIndex,
    createdAt: raw.createdAt.toNumber(),
    timeoutAt: raw.timeoutAt.toNumber(),
  }), []);

  const fetch = useCallback(async () => {
    if (!publicKey || !provider) return;
    setIsLoading(true);
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const program = new anchor.Program(matkaIdl as any, provider);
      const [pda] = getGameSessionPda(publicKey);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const raw = await (program.account as any).gameSession.fetch(pda) as OnChainGameSession;
      setGameSession(parse(raw));
    } catch {
      setGameSession(null); // account doesn't exist yet
    } finally {
      setIsLoading(false);
    }
  }, [publicKey, provider, parse]);

  useEffect(() => {
    fetch();
    if (!publicKey || !provider) return;

    const [pda] = getGameSessionPda(publicKey);
    let subId: number;

    (async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const program = new anchor.Program(matkaIdl as any, provider);
      // Subscribe to account changes on the PDA
      subId = connection.onAccountChange(pda, async () => {
        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const raw = await (program.account as any).gameSession.fetch(pda) as OnChainGameSession;
          setGameSession(parse(raw));
        } catch { /* account closed */ }
      }, 'confirmed');
    })();

    return () => {
      if (subId !== undefined) connection.removeAccountChangeListener(subId);
    };
  }, [connection, publicKey, provider, fetch, parse]);

  return { gameSession, isLoading, refresh: fetch };
}
