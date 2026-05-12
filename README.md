# 🎴 Matka.fun

Matka.fun is a high-performance, Web2.5 "off-chain" game architecture built on the Solana blockchain. It utilizes a secure **Escrow Vault** for handling deposits and withdrawals while running the high-frequency game logic (betting, card selection, and payouts) in a fast, low-latency off-chain environment.

## 🏗 Architecture

The project is structured as a monorepo containing:

- **`matka-frontend`**: A premium React + Vite application with glassmorphism UI and smooth animations.
- **`matka-backend`**: A serverless-ready Express API (Vercel Functions) that handles game sessions, provably fair commitment schemes, and state management.
- **`matka-program`**: A Solana Anchor program that acts as a secure Escrow vault for player funds.

## 🚀 Key Features

- **Escrow Architecture**: Seamlessly deposit SOL into an in-game balance. Play fast without signing transactions for every single round.
- **Provably Fair**: Uses a server-side commitment scheme (HMAC-SHA256) where the game result is committed *before* the player makes a choice, and can be verified post-reveal.
- **High-Fidelity UI**: Modern, dark-editorial design with dynamic card animations and responsive layout.
- **Serverless Scaling**: Backend logic is optimized for Vercel Serverless Functions and persistent Postgres storage.

## 🛠 Tech Stack

- **Frontend**: React 19, Vite, Framer Motion, Lucide Icons, Solana Wallet Adapter.
- **Backend**: Node.js, Express, PostgreSQL (via `pg`), Redis (via `ioredis`), Zod.
- **Blockchain**: Solana, Anchor (Rust).
- **Deployment**: Vercel (Frontend + Serverless Backend).

## 🚦 Getting Started

### Prerequisites

- Node.js (v18+)
- Solana CLI & Anchor (for program development)
- A PostgreSQL database (e.g., Supabase, Neon)
- A Redis instance (e.g., Upstash)

### Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/luxw-tf/matka-frontend.git
   cd matka-frontend
   ```

2. Install dependencies:
   ```bash
   # In matka-frontend
   npm install
   ```

3. Setup environment variables:
   Create a `.env` file in the root with:
   ```env
   DATABASE_URL=your_postgres_url
   REDIS_URL=your_redis_url
   VITE_HMAC_SECRET=your_32_char_secret
   JWT_SECRET=your_jwt_secret
   ```

### Running Locally

```bash
# Start the frontend dev server
cd matka-frontend
npm run dev

# Start the backend dev server (optional, if testing locally)
cd ../matka-backend
npm run dev
```

## 🔒 Security & Fairness

1. **Commitment**: The server generates a `serverSeed` and hashes it with the `clientSeed` and `nonce` to create a `commitmentHash`.
2. **Choice**: The player selects a card without knowing the `serverSeed`.
3. **Reveal**: After the round, the `serverSeed` is revealed. The player can verify that `sha256(serverSeed + clientSeed + nonce)` matches the original commitment.

## 📄 License

MIT
