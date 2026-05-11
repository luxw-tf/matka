import { useState, useCallback } from 'react';
import { Navbar } from './components/Navbar';
import { GameArea } from './components/GameArea';
import type { CardData } from './components/GameArea';

type GameState = 'idle' | 'playing' | 'round_won' | 'game_won' | 'lost';

const COLORS = [
  'color-purple', 'color-red', 'color-blue', 
  'color-green', 'color-orange', 'color-teal'
];

function shuffle<T>(array: T[]): T[] {
  const newArray = [...array];
  for (let i = newArray.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [newArray[i], newArray[j]] = [newArray[j], newArray[i]];
  }
  return newArray;
}

function generateCards(targetNumber: number): CardData[] {
  const shuffledColors = shuffle(COLORS).slice(0, 3);
  const targetIndex = Math.floor(Math.random() * 3);
  
  return Array.from({ length: 3 }).map((_, i) => {
    let actualNumber = targetNumber;
    if (i !== targetIndex) {
      // generate a random number different from targetNumber
      do {
        actualNumber = Math.floor(Math.random() * 100) + 1;
      } while (actualNumber === targetNumber);
    }

    return {
      id: `card-${Date.now()}-${i}`,
      isRevealed: false,
      isTarget: i === targetIndex,
      actualNumber: actualNumber,
      colorClass: shuffledColors[i],
    };
  });
}

function App() {
  const [balance, setBalance] = useState<number>(1000);
  const [betAmount, setBetAmount] = useState<number>(10);
  const [targetNumber, setTargetNumber] = useState<number>(7);
  const [gameState, setGameState] = useState<GameState>('idle');
  const [currentRound, setCurrentRound] = useState<number>(1);
  const [cards, setCards] = useState<CardData[]>([]);

  const handleStart = useCallback(() => {
    if (gameState === 'idle') {
      if (betAmount > balance || betAmount <= 0) return;
      if (targetNumber < 1 || targetNumber > 100) return;
      setBalance(b => b - betAmount);
      setCurrentRound(1);
    } else if (gameState === 'round_won') {
      setCurrentRound(r => r + 1);
    }
    
    setCards(generateCards(targetNumber));
    setGameState('playing');
  }, [gameState, betAmount, balance, targetNumber]);

  const handleCardSelect = useCallback((id: string) => {
    if (gameState !== 'playing') return;

    setCards(prev => {
      const newCards = prev.map(card => 
        card.id === id ? { ...card, isRevealed: true } : card
      );
      
      const selectedCard = newCards.find(c => c.id === id);
      if (selectedCard) {
        if (!selectedCard.isTarget) {
          // Reveal all cards on loss
          setGameState('lost');
          return newCards.map(c => ({ ...c, isRevealed: true }));
        } else {
          if (currentRound === 3) {
            setGameState('game_won');
          } else {
            setGameState('round_won');
          }
        }
      }
      return newCards;
    });
  }, [gameState, currentRound]);

  const handleCashout = useCallback(() => {
    const multiplier = currentRound; // R1 = 1x, R2 = 2x, R3 = 3x
    setBalance(b => b + (betAmount * multiplier));
    setGameState('idle');
    setCards([]);
    setCurrentRound(1);
  }, [currentRound, betAmount]);

  return (
    <>
      <Navbar balance={balance} />
      <GameArea 
        gameState={gameState}
        currentRound={currentRound}
        cards={cards}
        onCardSelect={handleCardSelect}
        onStart={handleStart}
        onCashout={handleCashout}
        betAmount={betAmount}
        setBetAmount={setBetAmount}
        targetNumber={targetNumber}
        setTargetNumber={setTargetNumber}
        currentMultiplier={currentRound}
      />
    </>
  );
}

export default App;
