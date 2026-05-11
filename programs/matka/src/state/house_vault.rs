use anchor_lang::prelude::*;

/// Global house treasury — single PDA controlled by the program.
/// PDA seeds: ["house_vault"]
#[account]
pub struct HouseVault {
    /// Deployer wallet (authority for admin functions)
    pub authority: Pubkey,
    /// Lifetime bets received (lamports)
    pub total_volume: u64,
    /// Lifetime payouts made (lamports)
    pub total_payouts: u64,
    /// PDA bump
    pub bump: u8,
}

impl HouseVault {
    pub const LEN: usize = 8   // discriminator
        + 32    // authority
        + 8     // total_volume
        + 8     // total_payouts
        + 1;    // bump
}

pub const MIN_BET: u64 = 1_000_000;         // 0.001 SOL
pub const MAX_BET: u64 = 1_000_000_000;     // 1 SOL
pub const GAME_TIMEOUT_SECS: i64 = 300;     // 5 minutes
pub const HOUSE_VAULT_SEED: &[u8] = b"house_vault";
pub const GAME_SESSION_SEED: &[u8] = b"game_session";
