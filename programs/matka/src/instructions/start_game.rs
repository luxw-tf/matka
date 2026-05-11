use anchor_lang::prelude::*;
use anchor_lang::system_program;
use solana_program::hash::hashv;
use crate::state::{
    HouseVault, GameSession, GameState,
    HOUSE_VAULT_SEED, GAME_SESSION_SEED,
    MIN_BET, MAX_BET, GAME_TIMEOUT_SECS,
};
use crate::errors::MatkaError;
use crate::events::GameStarted;

#[derive(Accounts)]
pub struct StartGame<'info> {
    #[account(mut)]
    pub player: Signer<'info>,

    #[account(
        mut,
        seeds = [HOUSE_VAULT_SEED],
        bump = house_vault.bump,
    )]
    pub house_vault: Account<'info, HouseVault>,

    #[account(
        init_if_needed,
        payer = player,
        space = GameSession::LEN,
        seeds = [GAME_SESSION_SEED, player.key().as_ref()],
        bump,
    )]
    pub game_session: Account<'info, GameSession>,

    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<StartGame>, bet_amount: u64, target_number: u8) -> Result<()> {
    // --- Validations ---
    require!(
        target_number >= 1 && target_number <= 100,
        MatkaError::InvalidTargetNumber
    );
    require!(bet_amount >= MIN_BET, MatkaError::BetTooSmall);
    require!(bet_amount <= MAX_BET, MatkaError::BetTooLarge);

    // Check no active game (allow restart from terminal states)
    let session = &ctx.accounts.game_session;
    let can_start = matches!(
        session.state,
        GameState::Lost | GameState::CashedOut | GameState::GameWon | GameState::Expired
    ) || session.player == Pubkey::default();

    require!(can_start, MatkaError::ActiveGameExists);

    // Check house has enough liquidity for 3x payout
    let house_balance = ctx.accounts.house_vault.get_lamports();
    require!(
        house_balance >= bet_amount * 3,
        MatkaError::InsufficientHouseFunds
    );

    // --- Transfer bet from player to house_vault ---
    let cpi_ctx = CpiContext::new(
        ctx.accounts.system_program.to_account_info(),
        system_program::Transfer {
            from: ctx.accounts.player.to_account_info(),
            to: ctx.accounts.house_vault.to_account_info(),
        },
    );
    system_program::transfer(cpi_ctx, bet_amount)?;

    // --- Generate deterministic seed for entropy (combined with off-chain VRF later) ---
    let clock = Clock::get()?;
    let user_random = hashv(&[
        &clock.unix_timestamp.to_le_bytes(),
        ctx.accounts.player.key().as_ref(),
        &bet_amount.to_le_bytes(),
        &clock.slot.to_le_bytes(),
    ]);
    // Store first 8 bytes as sequence number (real Pyth would give us an actual sequence)
    let entropy_sequence = u64::from_le_bytes(user_random.to_bytes()[..8].try_into().unwrap());

    // --- Initialize game session ---
    let game_session = &mut ctx.accounts.game_session;
    game_session.player = ctx.accounts.player.key();
    game_session.bet_amount = bet_amount;
    game_session.target_number = target_number;
    game_session.current_round = 1;
    game_session.state = GameState::WaitingForVrf;
    game_session.card_layout = [0, 0, 0];
    game_session.target_card_index = 0;
    game_session.entropy_sequence = entropy_sequence;
    game_session.bump = ctx.bumps.game_session;
    game_session.created_at = clock.unix_timestamp;
    game_session.timeout_at = clock.unix_timestamp + GAME_TIMEOUT_SECS;

    // --- Update house stats ---
    let house_vault = &mut ctx.accounts.house_vault;
    house_vault.total_volume = house_vault.total_volume.saturating_add(bet_amount);

    emit!(GameStarted {
        player: ctx.accounts.player.key(),
        bet_amount,
        target_number,
        round: 1,
        timestamp: clock.unix_timestamp,
    });

    msg!(
        "Game started: player={}, bet={}, target={}, sequence={}",
        ctx.accounts.player.key(),
        bet_amount,
        target_number,
        entropy_sequence
    );

    Ok(())
}
