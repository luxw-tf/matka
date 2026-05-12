import React from 'react';
import { motion } from 'framer-motion';
import './NumberCard.css';

interface NumberCardProps {
  id: string;
  isRevealed: boolean;
  isTarget: boolean;
  actualNumber: number;
  onClick: () => void;
  disabled: boolean;
  colorClass: string;
  index: number;
  totalCards: number;
  isRoundOver: boolean;
}

export const NumberCard: React.FC<NumberCardProps> = ({
  isRevealed,
  isTarget,
  actualNumber,
  onClick,
  disabled,
  colorClass,
  index,
  totalCards,
  isRoundOver
}) => {
  // Calculate a subtle tilt and offset based on index to mimic the reference image
  // We want the middle one (index 1) to be prominent if not revealed, or just fan them out
  const offset = (index - (totalCards - 1) / 2);
  const rotation = offset * 5;
  const yOffset = Math.abs(offset) * 20;

  const isMobile = typeof window !== 'undefined' && window.innerWidth <= 768;

  return (
    <motion.div
      className={`card-container ${disabled && !isRevealed ? 'disabled' : ''}`}
      onClick={() => !disabled && onClick()}
      initial={{ y: 100, opacity: 0 }}
      animate={{ 
        x: (isRoundOver && !isMobile) ? offset * 250 : 0,
        y: isRevealed ? 0 : yOffset, 
        rotate: isRevealed || isRoundOver ? 0 : rotation,
        opacity: 1,
        scale: isRevealed ? 1.05 : 1,
        zIndex: isRevealed ? 10 : 5 - Math.abs(offset)
      }}
      whileHover={!disabled && !isRevealed && !isRoundOver ? { 
        y: yOffset - 20, 
        scale: 1.05, 
        rotate: 0,
        zIndex: 20 
      } : {}}
      transition={{ type: "spring", stiffness: 260, damping: 20 }}
    >
      <motion.div
        className="card-inner"
        initial={false}
        animate={{ rotateY: isRevealed ? 180 : 0 }}
        transition={{ duration: 0.6, type: "spring", stiffness: 200, damping: 20 }}
      >
        {/* Card Front (Back of the actual game card - before reveal) */}
        <div className={`card-face card-front ${colorClass}`}>
          <div className="card-pattern"></div>
          <div className="card-content-unrevealed">
            <span className="question-mark">?</span>
            <span className="card-brand">Matka</span>
          </div>
        </div>

        {/* Card Back (Revealed side) */}
        <div className={`card-face card-back ${!isTarget && isRevealed ? 'mine' : 'safe'}`}>
          <div className="reveal-content">
            <span className="result-number">{actualNumber}</span>
            {isTarget ? (
              <span className="result-text success-text">Match!</span>
            ) : (
              <span className="result-text error-text">Bust</span>
            )}
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};
