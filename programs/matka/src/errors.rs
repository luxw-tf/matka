use anchor_lang::prelude::*;

#[error_code]
pub enum MatkaError {
    #[msg("Target number must be between 1 and 100")]
    InvalidTargetNumber,

    #[msg("Bet amount below minimum (0.001 SOL)")]
    BetTooSmall,

    #[msg("Bet amount above maximum (1 SOL)")]
    BetTooLarge,

    #[msg("Player already has an active game — finish or expire it first")]
    ActiveGameExists,

    #[msg("Game is not in Playing state — cannot select a card now")]
    GameNotInPlayingState,

    #[msg("Card index must be 0, 1, or 2")]
    InvalidCardIndex,

    #[msg("Game has expired — too much time has passed")]
    GameExpired,

    #[msg("Only the original player can select cards")]
    UnauthorizedPlayer,

    #[msg("Randomness not yet fulfilled — wait for VRF callback")]
    VrfNotFulfilled,

    #[msg("House vault has insufficient funds for this payout")]
    InsufficientHouseFunds,

    #[msg("Cannot cashout in current game state — must be RoundWon")]
    InvalidCashoutState,

    #[msg("Game is not in RoundWon state — cannot continue to next round")]
    InvalidContinueState,

    #[msg("Game has not expired yet — timeout has not passed")]
    GameNotExpired,

    #[msg("Game is already in a terminal state")]
    GameAlreadyTerminal,

    #[msg("Randomness not yet set — VRF not fulfilled")]
    RandomnessNotSet,

    #[msg("Invalid game state for this operation")]
    InvalidGameState,
}
