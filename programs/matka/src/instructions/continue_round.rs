use anchor_lang::prelude::*;
use solana_program::hash::hashv;
use crate::state::{GameSession, GameState, GAME_SESSION_SEED};
use crate::errors::MatkaError;
use crate::events::NextRoundStarted;

#[derive(Accounts)]
pub struct ContinueRound<'info> {
    #[account(mut)]
    pub player: Signer<'info>,

    #[account(
        mut,
        seeds = [GAME_SESSION_SEED, player.key().as_ref()],
        bump = game_session.bump,
        has_one = player @ MatkaError::UnauthorizedPlayer,
    )]
    pub game_session: Account<'info, GameSession>,
}

pub fn handler(ctx: Context<ContinueRound>) -> Result<()> {
    let game_session = &mut ctx.accounts.game_session;

    require!(
        game_session.state == GameState::RoundWon,
        MatkaError::InvalidContinueState
    );
    require!(game_session.current_round < 3, MatkaError::InvalidGameState);

    let clock = Clock::get()?;

    // Advance round
    game_session.current_round += 1;
    game_session.state = GameState::WaitingForVrf;
    game_session.card_layout = [0, 0, 0];
    game_session.target_card_index = 0;

    // Generate new entropy seed for next round's VRF request
    let new_entropy = hashv(&[
        &clock.unix_timestamp.to_le_bytes(),
        ctx.accounts.player.key().as_ref(),
        &game_session.current_round.to_le_bytes(),
        &clock.slot.to_le_bytes(),
    ]);
    game_session.entropy_sequence = u64::from_le_bytes(
        new_entropy.to_bytes()[..8].try_into().unwrap()
    );

    emit!(NextRoundStarted {
        player: ctx.accounts.player.key(),
        new_round: game_session.current_round,
    });

    msg!(
        "ContinueRound: player={}, new_round={}",
        ctx.accounts.player.key(),
        game_session.current_round
    );

    Ok(())
}
