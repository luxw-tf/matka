use anchor_lang::prelude::*;

pub mod state;
pub mod errors;
pub mod events;
pub mod instructions;

use instructions::*;

declare_id!("Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS");

#[program]
pub mod matka {
    use super::*;

    /// Creates the house treasury PDA. Call once on deployment.
    pub fn initialize_house(ctx: Context<InitializeHouse>) -> Result<()> {
        instructions::initialize_house::handler(ctx)
    }

    /// Player places a bet and starts a new game. Locks SOL in house vault.
    /// Game enters WaitingForVrf state — front-end polls for Playing state.
    pub fn start_game(ctx: Context<StartGame>, bet_amount: u64, target_number: u8) -> Result<()> {
        instructions::start_game::handler(ctx, bet_amount, target_number)
    }

    /// VRF callback — sets card layout (target hidden among decoys).
    /// In production: called by Pyth Entropy keeper.
    /// In tests: called directly with known random_bytes.
    pub fn fulfill_randomness(ctx: Context<FulfillRandomness>, random_bytes: [u8; 32]) -> Result<()> {
        instructions::fulfill_randomness::handler(ctx, random_bytes)
    }

    /// Player selects a card by index (0, 1, or 2).
    /// If correct and round 3: auto-pays 3x. Otherwise: RoundWon or Lost.
    pub fn select_card(ctx: Context<SelectCard>, card_index: u8) -> Result<()> {
        instructions::select_card::handler(ctx, card_index)
    }

    /// Player cashes out after winning a round. Pays current multiplier × bet.
    pub fn cashout(ctx: Context<Cashout>) -> Result<()> {
        instructions::cashout::handler(ctx)
    }

    /// Player continues to the next round after a win (instead of cashing out).
    pub fn continue_to_next_round(ctx: Context<ContinueRound>) -> Result<()> {
        instructions::continue_round::handler(ctx)
    }

    /// Anyone can call to expire a timed-out game.
    /// Refunds bet if VRF never fulfilled. House keeps bet if player abandoned mid-game.
    pub fn expire_game(ctx: Context<ExpireGame>) -> Result<()> {
        instructions::expire_game::handler(ctx)
    }
}
