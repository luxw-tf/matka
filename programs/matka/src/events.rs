use anchor_lang::prelude::*;

/// Emitted when a new game is started and bet is locked
#[event]
pub struct GameStarted {
    pub player: Pubkey,
    pub bet_amount: u64,
    pub target_number: u8,
    pub round: u8,
    pub timestamp: i64,
}

/// Emitted when VRF fulfills — reveals card numbers but NOT which index has target
#[event]
pub struct RandomnessFulfilled {
    pub player: Pubkey,
    /// All three card values — target is hidden among them
    pub card_layout: [u8; 3],
    /// NOTE: target_card_index is intentionally NOT included here
}

/// Emitted when player selects a card — reveals the correct index NOW
#[event]
pub struct CardSelected {
    pub player: Pubkey,
    pub card_index: u8,
    pub correct: bool,
    /// Now safe to reveal — player has already committed
    pub target_card_index: u8,
    pub round: u8,
}

/// Emitted when player wins a round (correct pick, not round 3)
#[event]
pub struct RoundWon {
    pub player: Pubkey,
    pub round: u8,
    /// What they'd receive if they cashout right now
    pub potential_payout: u64,
}

/// Emitted when player wins all 3 rounds — SOL is auto-transferred
#[event]
pub struct GameWon {
    pub player: Pubkey,
    pub payout: u64,
    pub rounds_played: u8,
}

/// Emitted when player picks the wrong card
#[event]
pub struct GameLost {
    pub player: Pubkey,
    pub round: u8,
    pub bet_amount: u64,
}

/// Emitted when player manually cashes out between rounds
#[event]
pub struct CashedOut {
    pub player: Pubkey,
    pub round: u8,
    pub payout: u64,
    pub multiplier: u8,
}

/// Emitted when continue_to_next_round is called
#[event]
pub struct NextRoundStarted {
    pub player: Pubkey,
    pub new_round: u8,
}

/// Emitted when expire_game cleans up a timed-out session
#[event]
pub struct GameExpired {
    pub player: Pubkey,
    /// true if bet was refunded (WaitingForVrf state — VRF never came)
    pub refunded: bool,
    pub bet_amount: u64,
}
