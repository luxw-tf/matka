import React from 'react';
import { Gamepad2, Plus } from 'lucide-react';
import './Navbar.css';

interface NavbarProps {
  balance: number;
}

export const Navbar: React.FC<NavbarProps> = ({ balance }) => {
  return (
    <nav className="navbar">
      <div className="nav-left">
        <div className="nav-item active">
          <Gamepad2 size={24} />
          <span style={{ fontSize: '1.2rem', fontWeight: 'bold' }}>Matka</span>
        </div>
      </div>

      <div className="nav-center">
        {/* Placeholder for center if needed later */}
      </div>

      <div className="nav-right">
        <div className="balance-pill glass-panel">
          <div className="coin">M</div>
          <span className="balance-amount">{balance.toFixed(4)}</span>
          <button className="add-btn">
            <Plus size={14} />
          </button>
        </div>

        <div className="user-profile">
          <img src="https://api.dicebear.com/7.x/avataaars/svg?seed=Felix" alt="User" />
        </div>
      </div>
    </nav>
  );
};
