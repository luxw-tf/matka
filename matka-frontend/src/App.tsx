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
  | 'playing'
  | 'round_won'
  | 'game_won'
  | 'lost';

const ALL_COLORS = [
  'color-purple',
  'color-red',
  'color-blue',
  'color-green',
  'color-orange',
  'color-teal',
];

/** Fisher-Yates shuffle — returns a new shuffled copy */
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ─── App ─────────────────────────────────────────────────────────────────────

/**
 * Generate a fresh set of 3 cards for a given round.
 * The `roundKey` is prepended to the card IDs so React treats them as
 * completely new elements each round, re-triggering entry animations
 * and preventing any visual memory of previous card positions.
 * Colors are also shuffled independently every call.
 */
function generateCards(targetNumber: number, roundKey: string): CardData[] {
  const targetIdx = Math.floor(Math.random() * 3);
  const decoy1 = generateDecoy(targetNumber);
  const decoy2 = generateDecoy(targetNumber, decoy1);
  const numbers = [0, 0, 0];
  numbers[targetIdx] = targetNumber;
  const others = [0, 1, 2].filter(i => i !== targetIdx);
  numbers[others[0]] = decoy1;
  numbers[others[1]] = decoy2;
  // Shuffle 3 distinct colors for this round
  const colors = shuffle(ALL_COLORS).slice(0, 3);
  return numbers.map((num, i) => ({
    id: `${roundKey}-card-${i}`,   // unique per round → forces React remount
    isRevealed: false,
    isTarget: i === targetIdx,
    actualNumber: num,
    colorClass: colors[i],
  }));
}

function generateDecoy(exclude: number, alsoExclude?: number): number {
  let n: number;
  do { n = Math.floor(Math.random() * 100) + 1; }
  while (n === exclude || n === alsoExclude);
  return n;
}

function App() {
  const { publicKey } = useWallet();

  const {
    houseVaultReady,
    vaultBalance,
    checkingVault,
    txStatus,
    txError,
    initializeHouse,
    deposit,
    withdraw,
    clearError,
  } = useMatkaProgram();

  // ─── In-game balance (off-chain) ──────────────────────────────────────────
  const [ingameBalance, setIngameBalance] = useState<number>(0); // SOL

  // ─── Game state (fully off-chain) ─────────────────────────────────────────
  const [betAmountSol, setBetAmountSol] = useState<number>(0.01);
  const [targetNumber, setTargetNumber] = useState<number>(7);
  const [frontendState, setFrontendState] = useState<FrontendGameState>('idle');
  const [cards, setCards] = useState<CardData[]>([]);
  const [currentRound, setCurrentRound] = useState<number>(1);

  // ─── Deposit handler ─────────────────────────────────────────────────────
  const handleDeposit = useCallback(async (amountSol: number) => {
    clearError();
    try {
      await deposit(amountSol);
      // Credit the in-game balance after on-chain deposit confirms
      setIngameBalance(prev => parseFloat((prev + amountSol).toFixed(4)));
    } catch (e) {
      console.error('deposit failed:', e);
    }
  }, [deposit, clearError]);

  // ─── Withdraw handler ─────────────────────────────────────────────────────
  const handleWithdraw = useCallback(async (amountSol: number) => {
    if (!publicKey) return;
    if (amountSol > ingameBalance) {
      alert('Insufficient in-game balance');
      return;
    }
    clearError();
    try {
      await withdraw(amountSol, publicKey.toBase58());
      setIngameBalance(prev => parseFloat((prev - amountSol).toFixed(4)));
    } catch (e) {
      console.error('withdraw failed:', e);
    }
  }, [withdraw, publicKey, ingameBalance, clearError]);

  // ─── Start Game (off-chain) ───────────────────────────────────────────────
  const handleStart = useCallback(() => {
    if (!publicKey) return;
    if (betAmountSol > ingameBalance) {
      alert('Insufficient in-game balance. Please deposit first.');
      return;
    }
    clearError();
    // Deduct bet from in-game balance immediately
    setIngameBalance(prev => parseFloat((prev - betAmountSol).toFixed(4)));
    setCurrentRound(1);
    setCards(generateCards(targetNumber, `r1-${Date.now()}`));
    setFrontendState('playing');
  }, [publicKey, betAmountSol, targetNumber, ingameBalance, clearError]);

  // ─── Card Select (off-chain) ──────────────────────────────────────────────
  const handleCardSelect = useCallback((id: string) => {
    if (frontendState !== 'playing') return;
    // ID format: `{roundKey}-card-{index}` — extract the last segment
    const cardIndex = parseInt(id.split('-').pop() ?? '', 10);
    if (isNaN(cardIndex)) return;

    const selected = cards[cardIndex];
    if (!selected) return;

    // Flip all cards face up
    setCards(prev => prev.map(c => ({ ...c, isRevealed: true })));

    if (selected.isTarget) {
      if (currentRound === 3) {
        // Won all 3 rounds → credit 3x
        const payout = parseFloat((betAmountSol * 3).toFixed(4));
        setIngameBalance(prev => parseFloat((prev + payout).toFixed(4)));
        setFrontendState('game_won');
      } else {
        setFrontendState('round_won');
      }
    } else {
      // Lost — house keeps the bet (already deducted)
      setFrontendState('lost');
    }
  }, [frontendState, cards, currentRound, betAmountSol]);

  // ─── Cashout (off-chain) ─────────────────────────────────────────────────
  const handleCashout = useCallback(() => {
    const payout = parseFloat((betAmountSol * currentRound).toFixed(4));
    setIngameBalance(prev => parseFloat((prev + payout).toFixed(4)));
    setFrontendState('idle');
    setCards([]);
  }, [betAmountSol, currentRound]);

  // ─── Continue to next round (off-chain) ──────────────────────────────────
  const handleContinue = useCallback(() => {
    const nextRound = currentRound + 1;
    setCurrentRound(nextRound);
    // New round key forces React to fully remount all 3 cards with fresh animations
    setCards(generateCards(targetNumber, `r${nextRound}-${Date.now()}`));
    setFrontendState('playing');
  }, [currentRound, targetNumber]);

  // ─── Play Again ──────────────────────────────────────────────────────────
  const handlePlayAgain = useCallback(() => {
    setFrontendState('idle');
    setCards([]);
    setCurrentRound(1);
    clearError();
  }, [clearError]);

  const potentialPayout = parseFloat((betAmountSol * currentRound).toFixed(4));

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
        currentBetAmountSol={betAmountSol}
        commitmentHash={null}
        revealStatus={''}
        houseVaultReady={houseVaultReady}
        vaultBalance={vaultBalance}
        checkingVault={checkingVault}
        onInitializeHouse={initializeHouse}
        onFundVault={handleDeposit}
        ingameBalance={ingameBalance}
        onWithdraw={handleWithdraw}
      />
    </>
  );
}

export default App;
