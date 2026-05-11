import React from 'react';
import { NumberCard } from './NumberCard';
import { Play, Banknote, Loader2, Wallet } from 'lucide-react';
import './GameArea.css';

export interface CardData {
  id: string;
  isRevealed: boolean;
  isTarget: boolean;
  actualNumber: number;
  colorClass: string;
}

type FrontendGameState =
  | 'idle'
  | 'waiting_vrf'
  | 'playing'
  | 'round_won'
  | 'game_won'
  | 'lost';

interface GameAreaProps {
  gameState: FrontendGameState;
  currentRound: number;
  cards: CardData[];
  onCardSelect: (id: string) => void;
  onStart: () => void;
  onCashout: () => void;
  onContinue: () => void;
  onPlayAgain: () => void;
  betAmount: number;
  setBetAmount: (amount: number) => void;
  targetNumber: number;
  setTargetNumber: (amount: number) => void;
  currentMultiplier: number;
  potentialPayout: number;
  txStatus: string;
  txError: string | null;
  isWalletConnected: boolean;
  currentBetAmountSol: number;
}

export const GameArea: React.FC<GameAreaProps> = ({
  gameState,
  currentRound,
  cards,
  onCardSelect,
  onStart,
  onCashout,
  onContinue,
  onPlayAgain,
  betAmount,
  setBetAmount,
  targetNumber,
  setTargetNumber,
  currentMultiplier,
  potentialPayout,
  txStatus,
  txError,
  isWalletConnected,
  currentBetAmountSol,
}) => {
  const isProcessing = txStatus === 'signing' || txStatus === 'confirming';
  const isPolling = txStatus === 'polling' || gameState === 'waiting_vrf';

  return (
    <div className="game-area">
      <div className="game-header">
        {gameState !== 'idle' && gameState !== 'waiting_vrf' && (
          <div
            className="target-badge glass-panel"
            style={{
              display: 'inline-block',
              padding: '0.5rem 1rem',
              borderRadius: '1rem',
              marginBottom: '1rem',
              border: '1px solid var(--card-blue)',
              color: 'var(--card-blue)',
            }}
          >
            Target Number:{' '}
            <span style={{ fontWeight: 'bold', fontSize: '1.2rem' }}>
              {targetNumber}
            </span>
            &nbsp;&nbsp;Bet:{' '}
            <span style={{ fontWeight: 'bold' }}>
              {currentBetAmountSol.toFixed(3)} SOL
            </span>
          </div>
        )}

        <h1 className="main-title">
          {gameState === 'idle' && 'Select Your Number'}
          {gameState === 'waiting_vrf' && 'Shuffling Cards…'}
          {gameState === 'playing' && `Round ${currentRound}`}
          {gameState === 'round_won' && 'Round Won! Cashout or Continue?'}
          {gameState === 'game_won' && '🎉 Jackpot! 3x Win!'}
          {gameState === 'lost' && '💀 Busted!'}
        </h1>

        <p className="subtitle">
          {gameState === 'idle' && 'Pick a target number. Find it in every round to win.'}
          {gameState === 'waiting_vrf' && 'Waiting for on-chain randomness (VRF)…'}
          {gameState === 'playing' && 'Find your target number!'}
          {gameState === 'round_won' &&
            `Multiplier: ${currentMultiplier}x — Payout if cashout: ${potentialPayout.toFixed(4)} SOL`}
          {gameState === 'game_won' &&
            `You won ${potentialPayout.toFixed(4)} SOL! 3x payout sent to your wallet.`}
          {gameState === 'lost' && 'Wrong card! Better luck next time.'}
        </p>
      </div>

      <div className="game-content">
        {/* ── VRF Waiting Spinner ── */}
        {isPolling && (
          <div className="vrf-waiting glass-panel">
            <Loader2 size={48} className="spin-anim" />
            <p>
              {txStatus === 'confirming'
                ? 'Confirming transaction…'
                : 'Waiting for VRF randomness…'}
            </p>
            <span className="vrf-subtitle">
              Pyth Entropy is generating verifiable randomness on-chain
            </span>
          </div>
        )}

        {/* ── Idle: Bet Controls ── */}
        {gameState === 'idle' && !isPolling && (
          <div className="bet-controls glass-panel">
            {!isWalletConnected && (
              <div className="connect-hint">
                <Wallet size={32} />
                <p>Connect your Phantom or Solflare wallet to play</p>
              </div>
            )}

            <div className="bet-input-group">
              <label>Target Number (1–100)</label>
              <div className="input-wrapper">
                <span className="currency-symbol" style={{ color: 'var(--card-blue)' }}>
                  #
                </span>
                <input
                  type="number"
                  value={targetNumber}
                  onChange={(e) => setTargetNumber(Number(e.target.value))}
                  min={1}
                  max={100}
                  disabled={!isWalletConnected}
                  id="target-number-input"
                />
              </div>
            </div>

            <div className="bet-input-group">
              <label>Bet Amount (SOL)</label>
              <div className="input-wrapper">
                <span className="currency-symbol">◎</span>
                <input
                  type="number"
                  value={betAmount}
                  onChange={(e) => setBetAmount(Number(e.target.value))}
                  min={0.001}
                  max={1}
                  step={0.001}
                  disabled={!isWalletConnected}
                  id="bet-amount-input"
                />
              </div>
              <span className="input-hint">Min: 0.001 SOL · Max: 1 SOL</span>
            </div>

            <div className="multiplier-info">
              <div className="mult-item">
                Round 1: <span>1x</span>
              </div>
              <div className="mult-item">
                Round 2: <span>2x</span>
              </div>
              <div className="mult-item">
                Round 3: <span>3x</span>
              </div>
            </div>

            <button
              className="start-btn"
              onClick={onStart}
              disabled={!isWalletConnected || betAmount < 0.001 || isProcessing}
              id="start-game-btn"
            >
              {isProcessing ? (
                <Loader2 size={20} className="spin-anim" />
              ) : (
                <Play size={24} fill="currentColor" />
              )}
              {isProcessing ? 'Sending…' : 'Start Game'}
            </button>

            {txError && (
              <div className="tx-error">
                ⚠️ {txError}
              </div>
            )}
          </div>
        )}

        {/* ── Cards ── */}
        {(gameState === 'playing' ||
          gameState === 'round_won' ||
          gameState === 'game_won' ||
          gameState === 'lost') &&
          cards.length > 0 && (
            <div className="cards-container">
              {cards.map((card, index) => (
                <NumberCard
                  key={card.id}
                  id={card.id}
                  isRevealed={
                    card.isRevealed ||
                    gameState === 'lost' ||
                    gameState === 'game_won'
                  }
                  isTarget={card.isTarget}
                  actualNumber={card.actualNumber}
                  disabled={gameState !== 'playing' || card.isRevealed || isProcessing}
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

      {/* ── Action Panel: Win states ── */}
      {(gameState === 'round_won' || gameState === 'game_won') && (
        <div className="action-panel">
          <button
            className="cashout-btn"
            onClick={onCashout}
            disabled={isProcessing}
            id="cashout-btn"
          >
            {isProcessing ? (
              <Loader2 size={20} className="spin-anim" />
            ) : (
              <Banknote size={20} />
            )}
            Cashout {potentialPayout.toFixed(4)} SOL
          </button>

          {gameState === 'round_won' && (
            <button
              className="continue-btn"
              onClick={onContinue}
              disabled={isProcessing}
              id="continue-btn"
            >
              Continue to Round {currentRound + 1} →
            </button>
          )}
        </div>
      )}

      {/* ── Action Panel: Lost ── */}
      {gameState === 'lost' && (
        <div className="action-panel">
          <button
            className="continue-btn"
            onClick={onPlayAgain}
            id="play-again-btn"
          >
            Play Again
          </button>
        </div>
      )}

      {txError && gameState !== 'idle' && (
        <div className="tx-error" style={{ marginTop: '1rem' }}>
          ⚠️ {txError}
        </div>
      )}
    </div>
  );
};
