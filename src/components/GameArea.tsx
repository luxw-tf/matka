import React from 'react';
import { NumberCard } from './NumberCard';
import { Play, Banknote } from 'lucide-react';
import './GameArea.css';

export interface CardData {
  id: string;
  isRevealed: boolean;
  isTarget: boolean;
  actualNumber: number;
  colorClass: string;
}

interface GameAreaProps {
  gameState: 'idle' | 'playing' | 'round_won' | 'game_won' | 'lost';
  currentRound: number;
  cards: CardData[];
  onCardSelect: (id: string) => void;
  onStart: () => void;
  onCashout: () => void;
  betAmount: number;
  setBetAmount: (amount: number) => void;
  targetNumber: number;
  setTargetNumber: (amount: number) => void;
  currentMultiplier: number;
}

export const GameArea: React.FC<GameAreaProps> = ({
  gameState,
  currentRound,
  cards,
  onCardSelect,
  onStart,
  onCashout,
  betAmount,
  setBetAmount,
  targetNumber,
  setTargetNumber,
  currentMultiplier
}) => {
  return (
    <div className="game-area">
      <div className="game-header">
        {gameState !== 'idle' && (
          <div className="target-badge glass-panel" style={{ display: 'inline-block', padding: '0.5rem 1rem', borderRadius: '1rem', marginBottom: '1rem', border: '1px solid var(--card-blue)', color: 'var(--card-blue)' }}>
            Target Number: <span style={{ fontWeight: 'bold', fontSize: '1.2rem' }}>{targetNumber}</span>
          </div>
        )}
        <h1 className="main-title">
          {gameState === 'idle' && "Select Your Number"}
          {gameState === 'playing' && `Round ${currentRound}`}
          {gameState === 'round_won' && "Round Won! Cashout or Continue?"}
          {gameState === 'game_won' && "Jackpot! 3x Cashout!"}
          {gameState === 'lost' && "Busted!"}
        </h1>
        <p className="subtitle">
          {gameState === 'idle' && "Pick a target number. Find it in every round to win."}
          {gameState === 'playing' && "Find your target number!"}
          {gameState === 'round_won' && `Current Multiplier: ${currentMultiplier}x`}
        </p>
      </div>

      <div className="game-content">
        {gameState === 'idle' ? (
          <div className="bet-controls glass-panel">
            <div className="bet-input-group">
              <label>Target Number (1-100)</label>
              <div className="input-wrapper">
                <span className="currency-symbol" style={{ color: 'var(--card-blue)' }}>#</span>
                <input 
                  type="number" 
                  value={targetNumber} 
                  onChange={(e) => setTargetNumber(Number(e.target.value))}
                  min={1}
                  max={100}
                />
              </div>
            </div>

            <div className="bet-input-group">
              <label>Bet Amount</label>
              <div className="input-wrapper">
                <span className="currency-symbol">M</span>
                <input 
                  type="number" 
                  value={betAmount} 
                  onChange={(e) => setBetAmount(Number(e.target.value))}
                  min={1}
                />
              </div>
            </div>
            
            <div className="multiplier-info">
              <div className="mult-item">Round 1: <span>1x</span></div>
              <div className="mult-item">Round 2: <span>2x</span></div>
              <div className="mult-item">Round 3: <span>3x</span></div>
            </div>

            <button className="start-btn" onClick={onStart} disabled={betAmount <= 0}>
              <Play size={24} fill="currentColor" />
              Start Game
            </button>
          </div>
        ) : (
          <div className="cards-container">
            {cards.map((card, index) => (
              <NumberCard
                key={card.id}
                id={card.id}
                isRevealed={card.isRevealed || gameState === 'lost' || gameState === 'game_won'}
                isTarget={card.isTarget}
                actualNumber={card.actualNumber}
                disabled={gameState !== 'playing' || card.isRevealed}
                onClick={() => onCardSelect(card.id)}
                colorClass={card.colorClass}
                index={index}
                totalCards={cards.length}
                isRoundOver={gameState !== 'playing'}
              />
            ))}
          </div>
        )}
      </div>

      {(gameState === 'round_won' || gameState === 'game_won') && (
        <div className="action-panel">
          <button className="cashout-btn" onClick={onCashout}>
            <Banknote size={20} />
            Cashout M {(betAmount * currentMultiplier).toFixed(2)}
          </button>
          {gameState === 'round_won' && (
            <button className="continue-btn" onClick={() => onStart()}>
              Continue to Round {currentRound + 1}
            </button>
          )}
        </div>
      )}
      
      {gameState === 'lost' && (
        <div className="action-panel">
          <button className="continue-btn" onClick={() => window.location.reload()}>
            Play Again
          </button>
        </div>
      )}
    </div>
  );
};
