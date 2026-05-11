import React, { useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { Gamepad2, LogOut, Copy, Check } from 'lucide-react';
import { useSolBalance } from '../hooks/useSolBalance';
import './Navbar.css';

export const Navbar: React.FC = () => {
  const { publicKey, connected, disconnect, wallet } = useWallet();
  const { setVisible } = useWalletModal();
  const { balance } = useSolBalance();
  const [copied, setCopied] = useState(false);
  const [showMenu, setShowMenu] = useState(false);

  const shortAddress = publicKey
    ? `${publicKey.toBase58().slice(0, 4)}…${publicKey.toBase58().slice(-4)}`
    : null;

  const handleCopy = () => {
    if (!publicKey) return;
    navigator.clipboard.writeText(publicKey.toBase58());
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleConnect = () => setVisible(true);

  const handleDisconnect = () => {
    disconnect();
    setShowMenu(false);
  };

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
        {/* SOL Balance — only when connected */}
        {connected && publicKey && (
          <div className="balance-pill glass-panel">
            <div className="coin">◎</div>
            <span className="balance-amount">{balance.toFixed(3)} SOL</span>
          </div>
        )}

        {/* Wallet button — custom to avoid library display bugs */}
        {!connected ? (
          <button className="wallet-connect-btn" onClick={handleConnect} id="wallet-connect-btn">
            {wallet?.adapter.icon && (
              <img src={wallet.adapter.icon} alt="" width={18} height={18} />
            )}
            Connect Wallet
          </button>
        ) : (
          <div className="wallet-connected-wrapper" style={{ position: 'relative' }}>
            <button
              className="wallet-connected-btn"
              onClick={() => setShowMenu((v) => !v)}
              id="wallet-address-btn"
            >
              <span className="wallet-dot" />
              <span className="wallet-address">{shortAddress}</span>
            </button>

            {showMenu && (
              <div className="wallet-menu glass-panel">
                <button className="wallet-menu-item" onClick={handleCopy}>
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  {copied ? 'Copied!' : 'Copy address'}
                </button>
                <button className="wallet-menu-item disconnect" onClick={handleDisconnect}>
                  <LogOut size={14} />
                  Disconnect
                </button>
              </div>
            )}
          </div>
        )}

        {/* Avatar */}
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
