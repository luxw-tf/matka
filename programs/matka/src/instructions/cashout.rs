use anchor_lang::prelude::*;
use anchor_lang::system_program;
use crate::state::{GameSession, GameState, HouseVault, GAME_SESSION_SEED, HOUSE_VAULT_SEED};
use crate::errors::MatkaError;
use crate::events::CashedOut;

#[derive(Accounts)]
pub struct Cashout<'info> {
    #[account(mut)]
    pub player: Signer<'info>,

    #[account(
        mut,
        seeds = [GAME_SESSION_SEED, player.key().as_ref()],
        bump = game_session.bump,
        has_one = player @ MatkaError::UnauthorizedPlayer,
    )]
    pub game_session: Account<'info, GameSession>,

    #[account(
        mut,
        seeds = [HOUSE_VAULT_SEED],
        bump = house_vault.bump,
    )]
    pub house_vault: Account<'info, HouseVault>,

    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<Cashout>) -> Result<()> {
    let game_session = &mut ctx.accounts.game_session;

    require!(
        game_session.state == GameState::RoundWon,
        MatkaError::InvalidCashoutState
    );

    let round = game_session.current_round;
    let bet = game_session.bet_amount;
    let multiplier = round; // R1 = 1x, R2 = 2x, R3 = 3x
    let payout = bet.saturating_mul(multiplier as u64);
    let player_key = ctx.accounts.player.key();

    let house_vault = &ctx.accounts.house_vault;
    require!(
        house_vault.get_lamports() >= payout,
        MatkaError::InsufficientHouseFunds
    );

    // Transfer payout from house_vault PDA to player
    let seeds = &[HOUSE_VAULT_SEED, &[ctx.accounts.house_vault.bump]];
    let signer_seeds = &[&seeds[..]];

    let cpi_ctx = CpiContext::new_with_signer(
        ctx.accounts.system_program.to_account_info(),
        system_program::Transfer {
            from: ctx.accounts.house_vault.to_account_info(),
            to: ctx.accounts.player.to_account_info(),
        },
        signer_seeds,
    );
    system_program::transfer(cpi_ctx, payout)?;

    let house_vault = &mut ctx.accounts.house_vault;
    house_vault.total_payouts = house_vault.total_payouts.saturating_add(payout);

    game_session.state = GameState::CashedOut;

    emit!(CashedOut {
        player: player_key,
        round,
        payout,
        multiplier,
    });

    msg!(
        "CashedOut: player={}, round={}, multiplier={}x, payout={}",
        player_key, round, multiplier, payout
    );

    Ok(())
}
