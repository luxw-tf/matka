use anchor_lang::prelude::*;

/// One active game session per player wallet.
/// PDA seeds: ["game_session", player_pubkey]
#[account]
pub struct GameSession {
    /// The player's wallet address
    pub player: Pubkey,
    /// Lamports locked in this game
    pub bet_amount: u64,
    /// Player's chosen number (1–100)
    pub target_number: u8,
    /// Current round (1, 2, or 3)
    pub current_round: u8,
    /// Current state of the game
    pub state: GameState,
    /// Three card values — one is target_number, two are decoys.
    /// Set by VRF callback. [0,0,0] when WaitingForVrf.
    pub card_layout: [u8; 3],
    /// Which index (0,1,2) holds the target — set by VRF, NEVER emitted pre-pick
    pub target_card_index: u8,
    /// Pyth entropy sequence number for this request (used to verify callback)
    pub entropy_sequence: u64,
    /// PDA bump
    pub bump: u8,
    /// Unix timestamp of game creation
    pub created_at: i64,
    /// Unix timestamp after which the game can be expired (created_at + 300s)
    pub timeout_at: i64,
}

impl GameSession {
    pub const LEN: usize = 8   // discriminator
        + 32    // player
        + 8     // bet_amount
        + 1     // target_number
        + 1     // current_round
        + 1     // state (enum tag)
        + 3     // card_layout
        + 1     // target_card_index
        + 8     // entropy_sequence
        + 1     // bump
        + 8     // created_at
        + 8;    // timeout_at
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, PartialEq, Eq, Debug)]
pub enum GameState {
    /// Bet placed, waiting for VRF randomness to assign cards
    WaitingForVrf,
    /// VRF received, card layout set, player can pick a card
    Playing,
    /// Player picked the correct card — can cashout or continue
    RoundWon,
    /// Player won all 3 rounds — auto-paid 3x
    GameWon,
    /// Player picked wrong card — bet forfeited to house
    Lost,
    /// Player cashed out after winning a round
    CashedOut,
    /// Game timed out before completion
    Expired,
}
