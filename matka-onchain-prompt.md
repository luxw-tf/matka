# 🎴 Matka.fun — Backend / Smart Contract / Onchain Build Prompt

> **For:** AI coding agent (Cursor / Claude Code / Codex)  
> **Stack:** Solana + Anchor Framework + React (Vite + TypeScript)  
> **Frontend already built** — React/TypeScript/Vite, see context below. Your job is the entire onchain layer + glue code to connect it.

---

## 🧠 Frontend Context (What's Already Built)

The frontend is a React + TypeScript + Vite app. Key game logic already exists in local state:

```
src/
  App.tsx              ← game state machine, generateCards(), balance state
  components/
    GameArea.tsx       ← UI for idle/playing/round_won/game_won/lost states
    NumberCard.tsx     ← animated card flip component (framer-motion)
    Navbar.tsx         ← shows balance
```

**Current frontend game flow (local/mock):**
1. Player picks `targetNumber` (1–100) and `betAmount`
2. `generateCards()` uses `Math.random()` to place the target in one of 3 cards
3. Player flips a card → if it matches `targetNumber` → round won
4. Round 1 win = 1x cashout, Round 2 = 2x, Round 3 = 3x
5. Wrong card = Bust (lose bet)
6. Player can cashout after any win

**What needs to be replaced/wired:**
- `Math.random()` → **Verifiable on-chain randomness (Switchboard VRF or Pyth Entropy)**
- Local `balance` state → **real wallet SOL / SPL token balance**
- `handleStart`, `handleCardSelect`, `handleCashout` → **Anchor program instruction calls**
- "M" currency display → **SOL or a custom SPL token (MATKA)**

---

## 🏗️ Architecture Overview

```
┌─────────────────────────────────────────────────────────┐
│                    SOLANA PROGRAM (Anchor)               │
│                                                         │
│  Instructions:                                          │
│    initialize_house()     → deploy treasury PDA         │
│    start_game()           → deduct bet, store seed req  │
│    fulfill_randomness()   → VRF callback, place target  │
│    select_card()          → player picks card index     │
│    cashout()              → pay multiplied winnings     │
│                                                         │
│  Accounts:                                              │
│    HouseVault (PDA)       → holds all bet funds         │
│    GameSession (PDA)      → per-player game state       │
│    VrfAccount             → Switchboard VRF state       │
└─────────────────────────────────────────────────────────┘
         ↕ RPC calls via @coral-xyz/anchor
┌─────────────────────────────────────────────────────────┐
│              FRONTEND (already built)                   │
│  - Replace generateCards() with VRF result parsing      │
│  - Replace balance with useWallet().publicKey + RPC     │
│  - Replace handleStart/Select/Cashout with tx sends     │
└─────────────────────────────────────────────────────────┘
```

---

## 📦 Tech Stack & Versions

```toml
# Anchor.toml
[toolchain]
anchor_version = "0.30.1"
solana_version = "1.18.x"

[programs.localnet]
matka = "YOUR_PROGRAM_ID"
```

```json
// Frontend additional dependencies to install
{
  "@coral-xyz/anchor": "^0.30.1",
  "@solana/web3.js": "^1.91.0",
  "@solana/wallet-adapter-react": "^0.15.35",
  "@solana/wallet-adapter-react-ui": "^0.9.35",
  "@solana/wallet-adapter-wallets": "^0.19.32",
  "@solana/wallet-adapter-base": "^0.9.23"
}
```

**Randomness provider (choose one, Pyth Entropy preferred for speed):**
- **Option A — Pyth Entropy** (recommended, faster, simpler): `@pythnetwork/entropy-sdk-solana`
- **Option B — Switchboard VRF**: `@switchboard-xyz/solana.js`

---

## 🔐 Smart Contract Specification

### Program Name: `matka`
### File: `programs/matka/src/lib.rs`

---

### Account Structures

```rust
// Game session per player — one active game at a time
#[account]
pub struct GameSession {
    pub player: Pubkey,           // wallet address
    pub bet_amount: u64,          // lamports locked
    pub target_number: u8,        // player's chosen number (1–100)
    pub current_round: u8,        // 1, 2, or 3
    pub state: GameState,         // enum
    pub card_layout: [u8; 3],     // three numbers, one is target — SET BY VRF
    pub target_card_index: u8,    // which index (0,1,2) holds the target — SET BY VRF
    pub entropy_request: Pubkey,  // Pyth entropy request account / Switchboard VRF
    pub bump: u8,
    pub created_at: i64,
    pub timeout_at: i64,          // auto-expire after 5 minutes
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, PartialEq)]
pub enum GameState {
    WaitingForVrf,   // bet placed, waiting for randomness
    Playing,         // VRF received, cards set, player can pick
    RoundWon,        // correct card picked, can cashout or continue
    GameWon,         // won all 3 rounds
    Lost,            // picked wrong card
    CashedOut,       // player cashed out
    Expired,         // timed out
}

// House treasury — single PDA controlled by program
#[account]
pub struct HouseVault {
    pub authority: Pubkey,    // deployer wallet
    pub total_volume: u64,    // lifetime bets in lamports
    pub total_payouts: u64,   // lifetime payouts
    pub bump: u8,
}
```

---

### Instructions

#### 1. `initialize_house`
```
Accounts:
  - authority (signer, mut)
  - house_vault (PDA: seeds = [b"house_vault"], mut, init)
  - system_program

Logic:
  - Create HouseVault PDA
  - Store authority pubkey
  - Can only be called once (init constraint handles this)
```

#### 2. `start_game`
```
Accounts:
  - player (signer, mut)
  - house_vault (PDA, mut)
  - game_session (PDA: seeds = [b"game", player.key()], mut, init_if_needed)
  - entropy_account (mut) — Pyth Entropy or Switchboard VRF account
  - system_program

Args:
  - bet_amount: u64        (minimum: 0.001 SOL = 1_000_000 lamports)
  - target_number: u8      (must be 1–100, validated on-chain)

Logic:
  1. VALIDATE: target_number in [1, 100]
  2. VALIDATE: bet_amount >= MIN_BET (1_000_000 lamports)
  3. VALIDATE: no active game_session for this player (state must be CashedOut/Lost/Expired or account doesn't exist)
  4. Transfer bet_amount from player to house_vault PDA
  5. Request randomness from Pyth Entropy:
     - Generate a user_random_number (hash of slot + player pubkey + clock) — this is combined with Pyth's randomness for final result
     - Call entropy.request_with_callback() OR store entropy request pubkey
  6. Initialize GameSession:
     - player = player.key()
     - bet_amount = bet_amount
     - target_number = target_number
     - current_round = 1
     - state = GameState::WaitingForVrf
     - created_at = Clock::get().unix_timestamp
     - timeout_at = created_at + 300 (5 min)
  7. Emit StartGameEvent { player, bet_amount, target_number }
```

#### 3. `fulfill_randomness` (VRF callback)
```
Accounts:
  - game_session (PDA, mut)
  - entropy_account (Pyth entropy)
  - player (game_session.player, used for PDA derivation only)

Args:
  - random_bytes: [u8; 32]   (from Pyth Entropy callback)

Logic:
  1. VALIDATE: state == WaitingForVrf
  2. VALIDATE: caller is entropy program (check program_id)
  3. Use random_bytes to:
     a. Determine target_card_index = random_bytes[0] % 3  (0, 1, or 2)
     b. Generate two decoy numbers ≠ target_number:
        - decoy1 = derive_decoy(random_bytes[1..16], target_number)
        - decoy2 = derive_decoy(random_bytes[16..32], target_number)
        - fn derive_decoy(seed: &[u8], exclude: u8) -> u8:
            loop: num = (seed[0] % 100) + 1; if num != exclude return num
     c. Build card_layout[3]:
        - card_layout[target_card_index] = target_number
        - other two slots = decoy1, decoy2
  4. Set game_session.card_layout = card_layout
  5. Set game_session.target_card_index = target_card_index
  6. Set game_session.state = GameState::Playing
  7. Emit RandomnessFulfilled { player, card_layout } 
     NOTE: Do NOT emit target_card_index here (that would be cheatable)
     Frontend reveals card numbers only after player picks
```

**⚠️ CRITICAL: The card_layout (which number is where) IS emitted. The target_card_index IS NOT emitted until after the player picks. The frontend shows face-down cards — when player picks card index N, the contract verifies if N == target_card_index.**

#### 4. `select_card`
```
Accounts:
  - player (signer)
  - game_session (PDA, mut)
  - house_vault (PDA, mut) — needed for payout on game_won
  - system_program

Args:
  - card_index: u8   (must be 0, 1, or 2)

Logic:
  1. VALIDATE: state == GameState::Playing
  2. VALIDATE: card_index in [0, 1, 2]
  3. VALIDATE: player.key() == game_session.player
  4. VALIDATE: Clock::get().unix_timestamp < game_session.timeout_at

  5. If card_index == game_session.target_card_index:
     // CORRECT PICK
     if current_round == 3:
       state = GameState::GameWon
       payout = bet_amount * 3
       transfer payout from house_vault to player
       emit GameWon { player, payout }
     else:
       state = GameState::RoundWon
       emit RoundWon { player, round: current_round, next_multiplier: current_round + 1 }
  
  6. If card_index != game_session.target_card_index:
     // WRONG PICK — BUST
     state = GameState::Lost
     // bet already in house_vault, nothing to return
     emit GameLost { player, card_chosen: card_index, target_was: target_card_index }

  NOTE: Always emit all card_layout data here — player can now see all cards
```

#### 5. `cashout`
```
Accounts:
  - player (signer, mut)
  - game_session (PDA, mut)
  - house_vault (PDA, mut)
  - system_program

Logic:
  1. VALIDATE: state == GameState::RoundWon (only callable between rounds)
  2. VALIDATE: player.key() == game_session.player
  3. Calculate payout:
     - multiplier = current_round (R1=1x, R2=2x, R3=3x)
     - payout = bet_amount * multiplier
  4. Transfer payout from house_vault PDA to player
  5. Set state = GameState::CashedOut
  6. Emit CashedOut { player, round: current_round, payout }
```

#### 6. `continue_to_next_round`
```
Accounts:
  - player (signer)
  - game_session (PDA, mut)
  - entropy_account (mut)

Logic:
  1. VALIDATE: state == GameState::RoundWon
  2. VALIDATE: current_round < 3
  3. Increment current_round
  4. Set state = GameState::WaitingForVrf
  5. Request NEW randomness for next round (new card layout)
  6. Emit NextRoundStarted { player, round: current_round }
```

#### 7. `expire_game` (permissionless cleanup)
```
Accounts:
  - game_session (PDA, mut)
  - house_vault (PDA, mut)
  - player (the original player — used for PDA derivation, not signer)
  - caller (signer, mut) — anyone can call this for cleanup

Logic:
  1. VALIDATE: Clock::get().unix_timestamp > game_session.timeout_at
  2. VALIDATE: state is NOT CashedOut/GameWon/Lost already
  3. If state == WaitingForVrf:
     // refund — VRF never came back, player not at fault
     transfer bet_amount from house_vault back to player
  4. If state == Playing or RoundWon:
     // timed out mid-game, keep bet in house (house wins)
     // optionally: partial refund to player for Playing state
  5. state = GameState::Expired
  6. Emit GameExpired { player, reason }
```

---

### PDAs & Seeds

```rust
// House vault — global singleton
seeds = [b"house_vault"]

// Game session — one per player (overwritten each new game)  
seeds = [b"game_session", player.key().as_ref()]
```

---

### Economic Model

```
MIN_BET = 1_000_000 lamports (0.001 SOL)
MAX_BET = 1_000_000_000 lamports (1 SOL) — adjust based on house liquidity

House edge calculation:
- P(win round 1) = 1/3
- P(win round 2) = 1/3 (if continued)
- P(win round 3) = 1/3 (if continued)

Expected payout (if player always plays all 3 rounds):
= (1/3)*1 + (2/3)*(1/3)*2 + (2/3)*(2/3)*1*(1/3)*3 + ...
Actually simpler: 
- Bust R1: lose 1x (prob 2/3) 
- Cashout R1: get 1x (prob 1/3)
- If all continue to R3: expected value per bet = positive for house

House needs initial SOL in vault to cover 3x payouts.
Deploy with minimum 10x MAX_BET in house_vault.
```

---

## 🔮 Randomness Integration: Pyth Entropy (Recommended)

### Why Pyth Entropy over Switchboard VRF
- Faster: ~1 slot (400ms) vs VRF's 1-2 slots
- Simpler callback model
- Good docs for hackathon timeline

### Integration Pattern

```rust
// In Cargo.toml
[dependencies]
pythnet-sdk = { version = "2.0", features = ["entropy"] }
# OR check current package name: entropy-sdk-solana

// In start_game instruction:
// 1. Generate user_random_number from deterministic on-chain data
let user_random = hashv(&[
    &clock.unix_timestamp.to_le_bytes(),
    player.key().as_ref(),
    &game_session.bet_amount.to_le_bytes(),
]);

// 2. Call Pyth entropy CPI to request randomness
// The callback will call fulfill_randomness instruction

// 3. Store the entropy sequence_number in game_session
```

### Frontend polling for VRF fulfillment:
```typescript
// After start_game tx confirms, poll game_session account
const pollForVrfFulfillment = async (playerPubkey: PublicKey) => {
  const [gameSessionPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("game_session"), playerPubkey.toBuffer()],
    PROGRAM_ID
  );
  
  // Poll every 500ms for up to 10 seconds
  for (let i = 0; i < 20; i++) {
    await sleep(500);
    const session = await program.account.gameSession.fetch(gameSessionPda);
    if (session.state.playing) {
      // VRF fulfilled! Update frontend state
      setCards(parseCardLayout(session.cardLayout, session.targetNumber));
      setGameState('playing');
      return;
    }
  }
  throw new Error("VRF timeout");
};
```

---

## 🎮 Frontend Integration — Exact Changes Needed

### 1. Wallet Provider Setup (`src/main.tsx`)

```typescript
import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import { WalletModalProvider } from '@solana/wallet-adapter-react-ui';
import { PhantomWalletAdapter, SolflareWalletAdapter } from '@solana/wallet-adapter-wallets';
import { clusterApiUrl } from '@solana/web3.js';
import '@solana/wallet-adapter-react-ui/styles.css';

const wallets = [new PhantomWalletAdapter(), new SolflareWalletAdapter()];
const network = "devnet"; // change to mainnet-beta for prod

// Wrap <App /> in:
// <ConnectionProvider endpoint={clusterApiUrl(network)}>
//   <WalletProvider wallets={wallets} autoConnect>
//     <WalletModalProvider>
//       <App />
//     </WalletModalProvider>
//   </WalletProvider>
// </ConnectionProvider>
```

### 2. Program Hook (`src/hooks/useMatkaProgram.ts`) — Create This File

```typescript
// This file bridges Anchor program to React state
// Export:
//   - program: anchor.Program<Matka>
//   - gameSession: GameSession | null  (fetched account)
//   - startGame(betAmount: BN, targetNumber: number): Promise<void>
//   - selectCard(cardIndex: number): Promise<void>
//   - cashout(): Promise<void>
//   - continueToNextRound(): Promise<void>
//   - pollForVrf(): Promise<void>   ← polls until state changes from WaitingForVrf
```

### 3. App.tsx Changes

Replace these functions:
```typescript
// OLD (remove this):
function generateCards(targetNumber: number): CardData[] {
  // Math.random() based — REMOVE
}

// NEW: cards come from game_session.card_layout after VRF
// card_layout is [u8; 3] from the on-chain account
// frontend knows all 3 numbers but NOT which is target until player picks

function parseCardLayoutFromChain(
  cardLayout: number[],    // [num0, num1, num2] from chain
  targetNumber: number     // player's chosen target
): CardData[] {
  return cardLayout.map((num, i) => ({
    id: `card-${i}`,
    isRevealed: false,
    isTarget: false,          // ← UNKNOWN until player picks! Set to false
    actualNumber: num,        // ← visible number on card
    colorClass: COLORS[i],
  }));
}

// After selectCard tx confirms, the chain emits target_card_index
// Update the relevant card's isTarget = true, trigger reveal animation
```

### 4. Balance Display (`src/components/Navbar.tsx`)

```typescript
// Replace local balance state with:
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { LAMPORTS_PER_SOL } from '@solana/web3.js';

// const [balance, setBalance] = useState(0);
// useEffect: connection.getBalance(publicKey)
// Display as "X.XXX SOL" instead of "M XXXX"
```

### 5. Bet Amount

```typescript
// Change bet input to SOL units
// betAmount in UI = SOL (float)
// betAmount sent to contract = betAmount * LAMPORTS_PER_SOL (BN)
// Min bet = 0.001 SOL, display hint to user
```

---

## 📂 Project Structure to Create

```
matka/
├── programs/
│   └── matka/
│       ├── Cargo.toml
│       └── src/
│           ├── lib.rs              ← program entry, instruction routing
│           ├── instructions/
│           │   ├── mod.rs
│           │   ├── initialize_house.rs
│           │   ├── start_game.rs
│           │   ├── fulfill_randomness.rs
│           │   ├── select_card.rs
│           │   ├── cashout.rs
│           │   ├── continue_round.rs
│           │   └── expire_game.rs
│           ├── state/
│           │   ├── mod.rs
│           │   ├── game_session.rs
│           │   └── house_vault.rs
│           ├── errors.rs           ← custom error codes
│           └── events.rs           ← all emit! events
├── tests/
│   └── matka.ts                   ← Anchor TypeScript tests
├── app/   (or connect to existing matka-frontend/)
│   └── src/
│       ├── hooks/
│       │   ├── useMatkaProgram.ts  ← main hook
│       │   ├── useGameSession.ts   ← fetches + subscribes to game_session PDA
│       │   └── useSolBalance.ts    ← wallet SOL balance
│       ├── idl/
│       │   └── matka.json          ← auto-generated by anchor build
│       └── utils/
│           └── matka.ts            ← program ID, helper fns
├── Anchor.toml
└── Cargo.toml
```

---

## ❗ Error Codes (define in `errors.rs`)

```rust
#[error_code]
pub enum MatkaError {
    #[msg("Target number must be between 1 and 100")]
    InvalidTargetNumber,
    
    #[msg("Bet amount below minimum (0.001 SOL)")]
    BetTooSmall,
    
    #[msg("Bet amount above maximum (1 SOL)")]
    BetTooLarge,
    
    #[msg("Player already has an active game")]
    ActiveGameExists,
    
    #[msg("Game is not in playing state")]
    GameNotInPlayingState,
    
    #[msg("Card index must be 0, 1, or 2")]
    InvalidCardIndex,
    
    #[msg("Game has expired — too much time passed")]
    GameExpired,
    
    #[msg("Only original player can select cards")]
    UnauthorizedPlayer,
    
    #[msg("Randomness not yet fulfilled — wait for VRF")]
    VrfNotFulfilled,
    
    #[msg("House vault has insufficient funds for this payout")]
    InsufficientHouseFunds,
    
    #[msg("Cannot cashout in this game state")]
    InvalidCashoutState,
}
```

---

## 📡 Events (define in `events.rs`)

```rust
#[event]
pub struct GameStarted {
    pub player: Pubkey,
    pub bet_amount: u64,
    pub target_number: u8,
    pub timestamp: i64,
}

#[event]
pub struct RandomnessFulfilled {
    pub player: Pubkey,
    pub card_layout: [u8; 3],   // all 3 card numbers, target hidden among them
    // NOTE: target_card_index NOT emitted here
}

#[event]
pub struct CardSelected {
    pub player: Pubkey,
    pub card_index: u8,
    pub correct: bool,
    pub target_card_index: u8,  // revealed NOW after pick
    pub round: u8,
}

#[event]
pub struct RoundWon {
    pub player: Pubkey,
    pub round: u8,
    pub potential_payout: u64,  // if they cashout now
}

#[event]
pub struct GameWon {
    pub player: Pubkey,
    pub payout: u64,
    pub rounds_played: u8,     // always 3
}

#[event]
pub struct GameLost {
    pub player: Pubkey,
    pub round: u8,
    pub bet_amount: u64,
}

#[event]
pub struct CashedOut {
    pub player: Pubkey,
    pub round: u8,
    pub payout: u64,
    pub multiplier: u8,
}
```

---

## 🧪 Tests (`tests/matka.ts`)

Write tests covering:

```typescript
describe("matka", () => {
  it("initializes house vault", async () => { ... });
  
  it("starts a game and deducts bet from player", async () => { ... });
  
  it("fulfills randomness and sets card layout", async () => {
    // In tests, mock VRF by calling fulfill_randomness directly
    // with known random_bytes to verify deterministic card placement
  });
  
  it("correct card pick on round 1 → RoundWon state", async () => { ... });
  
  it("wrong card pick → Lost state, house keeps bet", async () => { ... });
  
  it("cashout after round 1 → receives 1x bet", async () => { ... });
  
  it("cashout after round 2 → receives 2x bet", async () => { ... });
  
  it("win all 3 rounds → receives 3x bet automatically", async () => { ... });
  
  it("cannot start new game with active session", async () => { ... });
  
  it("game expires after timeout", async () => { ... });
  
  it("expired game in WaitingForVrf state refunds player", async () => { ... });
  
  it("house edge: run 100 games, verify house profit", async () => { ... });
});
```

---

## 🚀 Deployment Checklist

```bash
# 1. Install Anchor CLI
cargo install --git https://github.com/coral-xyz/anchor anchor-cli --locked

# 2. Build program
anchor build

# 3. Copy IDL to frontend
cp target/idl/matka.json app/src/idl/matka.json
cp target/types/matka.ts app/src/types/matka.ts

# 4. Deploy to devnet
anchor deploy --provider.cluster devnet

# 5. Initialize house vault (run once)
anchor run initialize -- --cluster devnet

# 6. Fund house vault with SOL for payouts
# Transfer at least 10 SOL to house_vault PDA for devnet testing

# 7. Update frontend PROGRAM_ID
# app/src/utils/matka.ts → export const PROGRAM_ID = new PublicKey("YOUR_ID")
```

---

## 🎯 Hackathon-Specific Notes

### Target Track: Superteam India x Dodo Payments (10,000 USDG)
- Add Dodo Payments integration for fiat on-ramp to SOL
- Add India-specific payment methods (UPI link → SOL on-ramp)
- Frame as "India's first on-chain Satta Matka revival"

### Submission Requirements (from Colosseum Frontier):
1. ✅ Working on-chain demo (devnet or mainnet)
2. ✅ GitHub repo with Anchor program + frontend
3. ✅ Video demo showing full game flow (Phantom wallet → bet → card flip → cashout)
4. ✅ Track-specific angle (Superteam India, consumer game, payments)

### Minimum Viable Demo for Judges:
- Player connects Phantom wallet ✅
- Player sets target number + bet amount in SOL ✅
- Cards appear face-down after VRF fulfills ✅
- Player clicks a card — flip animation plays ✅
- Win/Lose state with actual SOL payout ✅
- Cashout button sends real SOL back ✅

### Nice-to-haves if time allows:
- [ ] Leaderboard (top winnings, stored on-chain or Supabase)
- [ ] House stats widget (total volume, total payouts)
- [ ] Sound effects on card flip
- [ ] Share win on X button with template tweet
- [ ] Mobile-optimized card layout (already partially done in NumberCard.tsx)

---

## ⚠️ Critical Implementation Notes

1. **Never use `Math.random()` in smart contract** — all randomness MUST come from Pyth Entropy or Switchboard VRF. This is the #1 audit failure point.

2. **The target_card_index must NEVER be readable from the account until after the player picks** — if you emit it too early, players can read chain state before picking. Use events carefully.

3. **House vault must have enough SOL** — check `house_vault.lamports() >= bet_amount * 3` in `start_game` before accepting bet. Reject if underfunded.

4. **Game session PDA uses player pubkey as seed** — this means one active game per wallet. This is intentional.

5. **Timeout mechanism** — VRF callbacks can fail. The 5-minute timeout + expire_game instruction is essential for player protection (refund if VRF never came) and house protection (forfeit if player abandons mid-game).

6. **Round continuity uses same game_session PDA** — when player continues to round 2/3, don't create a new account, just update state and request new VRF randomness within the same session.
```
