use anchor_lang::prelude::*;
use anchor_lang::system_program;
use crate::state::{GameSession, GameState, HouseVault, GAME_SESSION_SEED, HOUSE_VAULT_SEED};
use crate::errors::MatkaError;
use crate::events::GameExpired;

#[derive(Accounts)]
pub struct ExpireGame<'info> {
    /// CHECK: the original player — used for PDA derivation only, not required to sign
    pub player: UncheckedAccount<'info>,

    #[account(
        mut,
        seeds = [GAME_SESSION_SEED, player.key().as_ref()],
        bump = game_session.bump,
        has_one = player,
    )]
    pub game_session: Account<'info, GameSession>,

    #[account(
        mut,
        seeds = [HOUSE_VAULT_SEED],
        bump = house_vault.bump,
    )]
    pub house_vault: Account<'info, HouseVault>,

    /// Anyone can call this for cleanup — small incentive if desired
    #[account(mut)]
    pub caller: Signer<'info>,

    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<ExpireGame>) -> Result<()> {
    let clock = Clock::get()?;
    let game_session = &mut ctx.accounts.game_session;

    // Must be past timeout
    require!(
        clock.unix_timestamp > game_session.timeout_at,
        MatkaError::GameNotExpired
    );

    // Must not be in a terminal state already
    require!(
        !matches!(
            game_session.state,
            GameState::CashedOut | GameState::GameWon | GameState::Lost | GameState::Expired
        ),
        MatkaError::GameAlreadyTerminal
    );

    let refunded;
    let bet = game_session.bet_amount;
    let player_key = ctx.accounts.player.key();

    if game_session.state == GameState::WaitingForVrf {
        // VRF never came back — not player's fault, refund the bet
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
        system_program::transfer(cpi_ctx, bet)?;

        let house_vault = &mut ctx.accounts.house_vault;
        house_vault.total_payouts = house_vault.total_payouts.saturating_add(bet);
        refunded = true;
        msg!("VRF timeout — refunding {} lamports to player {}", bet, player_key);
    } else {
        // Playing or RoundWon — player abandoned mid-game, house keeps bet
        refunded = false;
        msg!("Game expired mid-play — house keeps bet. player={}", player_key);
    }

    game_session.state = GameState::Expired;

    emit!(GameExpired {
        player: player_key,
        refunded,
        bet_amount: bet,
    });

    Ok(())
}
