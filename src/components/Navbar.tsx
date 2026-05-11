import React from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { Gamepad2 } from 'lucide-react';
import { useSolBalance } from '../hooks/useSolBalance';
import './Navbar.css';

export const Navbar: React.FC = () => {
  const { publicKey, connected } = useWallet();
  const { balance } = useSolBalance();

  const shortAddress = publicKey
    ? `${publicKey.toBase58().slice(0, 4)}…${publicKey.toBase58().slice(-4)}`
    : null;

  return (
    <nav className="navbar">
      <div className="nav-left">
        <div className="nav-item active">
          <Gamepad2 size={24} />
          <span style={{ fontSize: '1.2rem', fontWeight: 'bold' }}>Matka</span>
        </div>
      </div>

      <div className="nav-center" />

      <div className="nav-right">
        {connected && publicKey && (
          <div className="balance-pill glass-panel">
            <div className="coin">◎</div>
            <span className="balance-amount">{balance.toFixed(3)} SOL</span>
          </div>
        )}

        {/* Wallet connect / disconnect button */}
        <div className="wallet-btn-wrapper">
          <WalletMultiButton />
        </div>

        {connected && shortAddress && (
          <div className="user-profile" title={publicKey?.toBase58()}>
            <img
              src={`https://api.dicebear.com/7.x/avataaars/svg?seed=${shortAddress}`}
              alt="User"
            />
          </div>
        )}
      </div>
    </nav>
  );
};
