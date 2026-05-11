import { useState, useCallback, useEffect } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { Navbar } from './components/Navbar';
import { GameArea } from './components/GameArea';
import type { CardData } from './components/GameArea';
import { useMatkaProgram } from './hooks/useMatkaProgram';
import { useWebSocket } from './hooks/useWebSocket';
import { lamportsToSol } from './utils/matka';
import type { WsRevealCompletedPayload } from './types/game';

// ─── Types ───────────────────────────────────────────────────────────────────

type FrontendGameState =
  | 'idle'
  | 'waiting_vrf'
  | 'playing'
  | 'round_won'
  | 'game_won'
  | 'lost';

const COLORS = [
  'color-purple',
  'color-red',
  'color-blue',
  'color-green',
  'color-orange',
  'color-teal',
];

// ─── Card Layout Parser ───────────────────────────────────────────────────────

function parseCardLayoutFromChain(cardLayout: number[]): CardData[] {
  return cardLayout.map((num, i) => ({
    id: `card-${i}`,
    isRevealed: false,
    isTarget: false,   // set only after backend reveal
    actualNumber: num,
    colorClass: COLORS[i % COLORS.length],
  }));
}

// ─── App ─────────────────────────────────────────────────────────────────────

function App() {
  const { publicKey } = useWallet();

  const {
    gameSession,
    txStatus,
    txError,
    houseVaultReady,
    checkingVault,
    initializeHouse,
    startGame,
    selectCard,
    cashout,
    continueToNextRound,
    refreshSession,
    commitmentHash,
    revealStatus,
    clearError,
  } = useMatkaProgram();

  // ─── Local UI state ────────────────────────────────────────────────────────
  const [betAmountSol, setBetAmountSol] = useState<number>(0.01);
  const [targetNumber, setTargetNumber] = useState<number>(7);
  const [frontendState, setFrontendState] = useState<FrontendGameState>('idle');
  const [cards, setCards] = useState<CardData[]>([]);
  const [currentRound, setCurrentRound] = useState<number>(1);
  const [revealedWinningCard, setRevealedWinningCard] = useState<number | null>(null);

  // ─── WebSocket reveal callback (extracted at top-level — rules of hooks) ───
  const handleRevealCompleted = useCallback((payload: WsRevealCompletedPayload) => {
    setRevealedWinningCard(payload.winningCard);
    setCards((prev) =>
      prev.map((c, i) => ({
        ...c,
        isTarget: i === payload.winningCard,
        isRevealed: i === payload.selectedCard || !payload.correct,
      }))
    );
  }, []); // no deps — only uses setters which are stable

  // ─── WebSocket ─────────────────────────────────────────────────────────────
  useWebSocket({
    userId: publicKey?.toBase58() ?? null,
    onRevealCompleted: handleRevealCompleted,
  });

  // ─── Sync on-chain state → frontend state ──────────────────────────────────
  useEffect(() => {
    if (!gameSession) {
      setFrontendState('idle');
      setCards([]);
      setRevealedWinningCard(null);
      return;
    }

    const { state, cardLayout, currentRound: round } = gameSession;
    setCurrentRound(round);

    switch (state) {
      case 'waitingForVrf':
        // Contractually this state is bypassed (randomness resolves in-tx),
        // but keep it for the optimistic "confirming tx" window in the UI.
        setFrontendState('waiting_vrf');
        setCards([]);
        break;

      case 'playing':
        if (cardLayout && cardLayout.some((n) => n > 0)) {
          setCards(parseCardLayoutFromChain(cardLayout));
        }
        setFrontendState('playing');
        break;

      case 'roundWon':
        if (revealedWinningCard !== null) {
          setCards((prev) =>
            prev.map((c, i) => ({ ...c, isTarget: i === revealedWinningCard }))
          );
        }
        setFrontendState('round_won');
        break;

      case 'gameWon':
        setFrontendState('game_won');
        setCards((prev) => prev.map((c) => ({ ...c, isRevealed: true })));
        break;

      case 'lost':
        setFrontendState('lost');
        setCards((prev) => prev.map((c) => ({ ...c, isRevealed: true })));
        break;

      case 'cashedOut':
      case 'expired':
        setFrontendState('idle');
        setCards([]);
        setRevealedWinningCard(null);
        break;
    }
  }, [gameSession, revealedWinningCard]);

  // ─── Handlers ──────────────────────────────────────────────────────────────

  const handleStart = useCallback(async () => {
    if (!publicKey) return;
    clearError();
    try {
      setFrontendState('waiting_vrf');
      await startGame(betAmountSol, targetNumber);
    } catch (e) {
      console.error('startGame failed:', e);
      setFrontendState('idle');
    }
  }, [publicKey, betAmountSol, targetNumber, startGame, clearError]);

  const handleCardSelect = useCallback(async (id: string) => {
    if (frontendState !== 'playing' || !gameSession) return;

    const cardIndex = parseInt(id.split('-')[1], 10);
    if (isNaN(cardIndex) || cardIndex < 0 || cardIndex > 2) return;

    // Optimistically flip the selected card face-up
    setCards((prev) =>
      prev.map((c, i) => (i === cardIndex ? { ...c, isRevealed: true } : c))
    );

    try {
      await selectCard(cardIndex);
      // WS onRevealCompleted will update isTarget from the server payload
    } catch (e) {
      console.error('selectCard failed:', e);
      refreshSession();
    }
  }, [frontendState, gameSession, selectCard, refreshSession]);

  const handleCashout = useCallback(async () => {
    try {
      await cashout();
      setFrontendState('idle');
      setCards([]);
      setRevealedWinningCard(null);
    } catch (e) {
      console.error('cashout failed:', e);
    }
  }, [cashout]);

  const handleContinue = useCallback(async () => {
    try {
      setFrontendState('waiting_vrf');
      setCards([]);
      setRevealedWinningCard(null);
      await continueToNextRound();
    } catch (e) {
      console.error('continueToNextRound failed:', e);
    }
  }, [continueToNextRound]);

  const handlePlayAgain = useCallback(() => {
    setFrontendState('idle');
    setCards([]);
    setCurrentRound(1);
    setRevealedWinningCard(null);
    clearError();
  }, [clearError]);

  // ─── Balance display ──────────────────────────────────────────────────────

  const potentialPayout = gameSession
    ? parseFloat(lamportsToSol(gameSession.betAmount * gameSession.currentRound))
    : 0;

  // ─── Render ──────────────────────────────────────────────────────────────

  return (
    <>
      <Navbar />
      <GameArea
        gameState={frontendState}
        currentRound={currentRound}
        cards={cards}
        onCardSelect={handleCardSelect}
        onStart={handleStart}
        onCashout={handleCashout}
        onContinue={handleContinue}
        onPlayAgain={handlePlayAgain}
        betAmount={betAmountSol}
        setBetAmount={setBetAmountSol}
        targetNumber={targetNumber}
        setTargetNumber={setTargetNumber}
        currentMultiplier={currentRound}
        potentialPayout={potentialPayout}
        txStatus={txStatus}
        txError={txError}
        isWalletConnected={!!publicKey}
        currentBetAmountSol={
          gameSession ? parseFloat(lamportsToSol(gameSession.betAmount)) : betAmountSol
        }
        commitmentHash={commitmentHash}
        revealStatus={revealStatus}
        houseVaultReady={houseVaultReady}
        checkingVault={checkingVault}
        onInitializeHouse={initializeHouse}
      />
    </>
  );
}

export default App;
