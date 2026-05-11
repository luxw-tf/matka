import { useState, useCallback, useEffect } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { Navbar } from './components/Navbar';
import { GameArea } from './components/GameArea';
import type { CardData } from './components/GameArea';
import { useMatkaProgram } from './hooks/useMatkaProgram';
import { lamportsToSol } from './utils/matka';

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

/**
 * Convert on-chain card_layout [u8; 3] to CardData[].
 * isTarget is always false at this point — we reveal it only after the player picks.
 */
function parseCardLayoutFromChain(cardLayout: number[]): CardData[] {
  return cardLayout.map((num, i) => ({
    id: `card-${i}`,
    isRevealed: false,
    isTarget: false,   // unknown until after pick — set correctly in handleCardSelect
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
    startGame,
    selectCard,
    cashout,
    continueToNextRound,
    refreshSession,
  } = useMatkaProgram();

  // Local UI state
  const [betAmountSol, setBetAmountSol] = useState<number>(0.01);
  const [targetNumber, setTargetNumber] = useState<number>(7);
  const [frontendState, setFrontendState] = useState<FrontendGameState>('idle');
  const [cards, setCards] = useState<CardData[]>([]);
  const [currentRound, setCurrentRound] = useState<number>(1);

  // ─── Sync on-chain state → frontend state ──────────────────────────────────
  useEffect(() => {
    if (!gameSession) {
      setFrontendState('idle');
      setCards([]);
      return;
    }

    const { state, cardLayout, currentRound: round } = gameSession;
    setCurrentRound(round);

    switch (state) {
      case 'waitingForVrf':
        setFrontendState('waiting_vrf');
        setCards([]);
        break;

      case 'playing':
        // Cards come from chain — all face-down, isTarget unknown
        if (cardLayout && cardLayout.some(n => n > 0)) {
          setCards(parseCardLayoutFromChain(cardLayout));
        }
        setFrontendState('playing');
        break;

      case 'roundWon':
        // Keep current cards visible with the correct reveal
        setFrontendState('round_won');
        break;

      case 'gameWon':
        setFrontendState('game_won');
        // Reveal all cards
        setCards(prev => prev.map(c => ({ ...c, isRevealed: true })));
        break;

      case 'lost':
        setFrontendState('lost');
        // Reveal all cards on loss
        setCards(prev => prev.map(c => ({ ...c, isRevealed: true })));
        break;

      case 'cashedOut':
      case 'expired':
        setFrontendState('idle');
        setCards([]);
        break;
    }
  }, [gameSession]);

  // ─── Handlers ──────────────────────────────────────────────────────────────

  const handleStart = useCallback(async () => {
    if (!publicKey) return;
    try {
      setFrontendState('waiting_vrf');
      await startGame(betAmountSol, targetNumber);
      // After startGame resolves VRF is done — sync will happen via useEffect
    } catch (e) {
      console.error('startGame failed:', e);
      setFrontendState('idle');
    }
  }, [publicKey, betAmountSol, targetNumber, startGame]);

  const handleCardSelect = useCallback(async (id: string) => {
    if (frontendState !== 'playing' || !gameSession) return;

    // Parse card index from id "card-0", "card-1", "card-2"
    const cardIndex = parseInt(id.split('-')[1], 10);
    if (isNaN(cardIndex) || cardIndex < 0 || cardIndex > 2) return;

    // Optimistically reveal the selected card
    setCards(prev => prev.map((c, i) =>
      i === cardIndex ? { ...c, isRevealed: true } : c
    ));

    try {
      await selectCard(cardIndex);
      // After tx confirms, useEffect will sync state from chain
      // We can also immediately reveal target card index from the session
      if (gameSession) {
        const wasCorrect = cardIndex === gameSession.targetCardIndex;
        setCards(prev => prev.map((c, i) => ({
          ...c,
          isTarget: i === gameSession.targetCardIndex,
          isRevealed: i === cardIndex || !wasCorrect, // reveal all on loss
        })));
      }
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
    } catch (e) {
      console.error('cashout failed:', e);
    }
  }, [cashout]);

  const handleContinue = useCallback(async () => {
    try {
      setFrontendState('waiting_vrf');
      setCards([]);
      await continueToNextRound();
    } catch (e) {
      console.error('continueToNextRound failed:', e);
    }
  }, [continueToNextRound]);

  const handlePlayAgain = useCallback(() => {
    setFrontendState('idle');
    setCards([]);
    setCurrentRound(1);
  }, []);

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
      />
    </>
  );
}

export default App;
