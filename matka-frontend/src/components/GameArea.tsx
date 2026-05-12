import React, { useState } from 'react';
import { NumberCard } from './NumberCard';
import { Play, Banknote, Loader2, Wallet, ArrowDownCircle, ArrowUpCircle } from 'lucide-react';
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
  commitmentHash: string | null;
  revealStatus: string;
  houseVaultReady: boolean;
  vaultBalance: number;
  checkingVault: boolean;
  onInitializeHouse: () => Promise<void>;
  onFundVault: (amountSol: number) => Promise<void>;
  ingameBalance: number;
  onWithdraw: (amountSol: number) => Promise<void>;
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
  houseVaultReady,
  vaultBalance,
  checkingVault,
  onInitializeHouse,
  onFundVault,
  ingameBalance,
  onWithdraw,
}) => {
  const isProcessing = txStatus === 'signing' || txStatus === 'confirming';
  const hasError = !!txError;

  // ── Deposit / Withdraw modal state ──
  const [depositAmt, setDepositAmt] = useState<number>(0.1);
  const [withdrawAmt, setWithdrawAmt] = useState<number>(0.1);
  const [showWallet, setShowWallet] = useState(false);

  return (
    <div className="game-area">
      <div className="game-header">
        {gameState !== 'idle' && (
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
          {gameState === 'idle'    && 'Select Your Number'}
          {gameState === 'playing' && `Round ${currentRound}`}
          {gameState === 'round_won' && 'Round Won! Cashout or Continue?'}
          {gameState === 'game_won'  && '🎉 Jackpot! 3x Win!'}
          {gameState === 'lost'      && '💀 Busted!'}
        </h1>

        <p className="subtitle">
          {gameState === 'idle'      && 'Pick a target number. Find it in every round to win.'}
          {gameState === 'playing'   && 'Find your target number!'}
          {gameState === 'round_won' && `Multiplier: ${currentMultiplier}x — Payout if cashout: ${potentialPayout.toFixed(4)} SOL`}
          {gameState === 'game_won'  && `You won ${potentialPayout.toFixed(4)} SOL! 3x payout added to in-game wallet.`}
          {gameState === 'lost'      && 'Wrong card! Better luck next time.'}
        </p>
      </div>

      <div className="game-content">

        {/* ── Error Banner ── */}
        {hasError && (
          <div className="tx-error-banner">
            <span>⚠️</span>
            <span>{txError}</span>
          </div>
        )}

        {/* ── In-Game Wallet Panel ── */}
        {gameState === 'idle' && isWalletConnected && (
          <div className="glass-panel" style={{ padding: '1.25rem', marginBottom: '1rem', borderRadius: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--card-teal, #63ffb4)', fontWeight: 600 }}>
                <Wallet size={18} />
                In-Game Balance: <span style={{ fontSize: '1.2rem', marginLeft: '0.25rem' }}>{ingameBalance.toFixed(4)} SOL</span>
              </div>
              <button
                className="continue-btn"
                style={{ padding: '0.35rem 0.85rem', fontSize: '0.8rem' }}
                onClick={() => setShowWallet(v => !v)}
              >
                {showWallet ? 'Hide' : 'Deposit / Withdraw'}
              </button>
            </div>

            {showWallet && (
              <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', marginTop: '0.5rem' }}>
                {/* Deposit */}
                <div className="bet-input-group" style={{ flex: 1, minWidth: '180px' }}>
                  <label>Deposit (SOL → In-game)</label>
                  <div className="input-wrapper">
                    <span className="currency-symbol">◎</span>
                    <input
                      type="number"
                      value={depositAmt}
                      onChange={e => setDepositAmt(Number(e.target.value))}
                      min={0.001}
                      step={0.01}
                      id="deposit-amount-input"
                    />
                  </div>
                  {/* Vault init banner if needed */}
                  {!checkingVault && !houseVaultReady && (
                    <button className="vault-init-btn" onClick={onInitializeHouse} disabled={isProcessing} id="init-house-btn" style={{ marginTop: '0.5rem' }}>
                      {isProcessing ? <Loader2 size={14} className="spin-anim" /> : '⚡'} Initialize Vault First
                    </button>
                  )}
                  <button
                    className="start-btn"
                    style={{ marginTop: '0.5rem', padding: '0.5rem 1rem', fontSize: '0.875rem' }}
                    onClick={() => onFundVault(depositAmt)}
                    disabled={!houseVaultReady || isProcessing || depositAmt <= 0}
                    id="deposit-btn"
                  >
                    {isProcessing ? <Loader2 size={16} className="spin-anim" /> : <ArrowDownCircle size={16} />}
                    {isProcessing ? 'Processing…' : `Deposit ${depositAmt} SOL`}
                  </button>
                </div>

                {/* Withdraw */}
                <div className="bet-input-group" style={{ flex: 1, minWidth: '180px' }}>
                  <label>Withdraw (In-game → Wallet)</label>
                  <div className="input-wrapper">
                    <span className="currency-symbol">◎</span>
                    <input
                      type="number"
                      value={withdrawAmt}
                      onChange={e => setWithdrawAmt(Number(e.target.value))}
                      min={0.001}
                      max={ingameBalance}
                      step={0.01}
                      id="withdraw-amount-input"
                    />
                  </div>
                  <button
                    className="continue-btn"
                    style={{ marginTop: '0.5rem', padding: '0.5rem 1rem', fontSize: '0.875rem', width: '100%' }}
                    onClick={() => onWithdraw(withdrawAmt)}
                    disabled={isProcessing || withdrawAmt <= 0 || withdrawAmt > ingameBalance}
                    id="withdraw-btn"
                  >
                    {isProcessing ? <Loader2 size={16} className="spin-anim" /> : <ArrowUpCircle size={16} />}
                    {isProcessing ? 'Processing…' : `Withdraw ${withdrawAmt} SOL`}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Idle: Bet Controls ── */}
        {gameState === 'idle' && (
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
                <span className="currency-symbol" style={{ color: 'var(--card-blue)' }}>#</span>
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
                  max={ingameBalance}
                  step={0.001}
                  disabled={!isWalletConnected}
                  id="bet-amount-input"
                />
              </div>
              <span className="input-hint">In-game balance: {ingameBalance.toFixed(4)} SOL</span>
            </div>

            <div className="multiplier-info">
              <div className="mult-item">Round 1: <span>1x</span></div>
              <div className="mult-item">Round 2: <span>2x</span></div>
              <div className="mult-item">Round 3: <span>3x</span></div>
            </div>

            <button
              className="start-btn"
              onClick={onStart}
              disabled={!isWalletConnected || betAmount < 0.001 || betAmount > ingameBalance || ingameBalance <= 0}
              id="start-game-btn"
              title={ingameBalance <= 0 ? 'Deposit SOL to your in-game wallet first' : ''}
            >
              <Play size={24} fill="currentColor" />
              Start Game
            </button>

            {ingameBalance <= 0 && isWalletConnected && (
              <p style={{ color: 'var(--card-orange, #ff9c3a)', fontSize: '0.85rem', textAlign: 'center', marginTop: '0.5rem' }}>
                ↑ Deposit SOL to your in-game wallet to play
              </p>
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

      {/* ── Action Panel: Win states ── */}
      {(gameState === 'round_won' || gameState === 'game_won') && (
        <div className="action-panel">
          <button
            className="cashout-btn"
            onClick={onCashout}
            id="cashout-btn"
          >
            <Banknote size={20} />
            Cashout {potentialPayout.toFixed(4)} SOL
          </button>

          {gameState === 'round_won' && (
            <button
              className="continue-btn"
              onClick={onContinue}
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
    </div>
  );
};
