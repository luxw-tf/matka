use anchor_lang::prelude::*;
use anchor_lang::system_program;
use crate::state::{GameSession, GameState, HouseVault, GAME_SESSION_SEED, HOUSE_VAULT_SEED};
use crate::errors::MatkaError;
use crate::events::{CardSelected, RoundWon, GameWon, GameLost};

#[derive(Accounts)]
pub struct SelectCard<'info> {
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

pub fn handler(ctx: Context<SelectCard>, card_index: u8) -> Result<()> {
    let game_session = &mut ctx.accounts.game_session;
    let clock = Clock::get()?;

    // Validations
    require!(
        game_session.state == GameState::Playing,
        MatkaError::GameNotInPlayingState
    );
    require!(card_index <= 2, MatkaError::InvalidCardIndex);
    require!(
        clock.unix_timestamp < game_session.timeout_at,
        MatkaError::GameExpired
    );

    let is_correct = card_index == game_session.target_card_index;
    let round = game_session.current_round;
    let bet = game_session.bet_amount;
    let player_key = ctx.accounts.player.key();

    // Always emit card selection with correct index revealed NOW (player committed)
    emit!(CardSelected {
        player: player_key,
        card_index,
        correct: is_correct,
        target_card_index: game_session.target_card_index,
        round,
    });

    if is_correct {
        if round == 3 {
            // Auto-pay 3x — game won!
            let payout = bet.saturating_mul(3);
            let house_vault = &ctx.accounts.house_vault;
            require!(
                house_vault.get_lamports() >= payout,
                MatkaError::InsufficientHouseFunds
            );

            // Transfer from house_vault PDA to player using PDA signer seeds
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

            game_session.state = GameState::GameWon;

            emit!(GameWon {
                player: player_key,
                payout,
                rounds_played: 3,
            });

            msg!("GameWon! player={}, payout={}", player_key, payout);
        } else {
            // Correct pick, not final round — go to RoundWon
            game_session.state = GameState::RoundWon;
            let potential_payout = bet.saturating_mul(round as u64);

            emit!(RoundWon {
                player: player_key,
                round,
                potential_payout,
            });

            msg!("RoundWon: round={}, potential_payout={}", round, potential_payout);
        }
    } else {
        // Wrong card — house keeps the bet
        game_session.state = GameState::Lost;

        emit!(GameLost {
            player: player_key,
            round,
            bet_amount: bet,
        });

        msg!("GameLost: player={}, round={}, bet={}", player_key, round, bet);
    }

    Ok(())
}
