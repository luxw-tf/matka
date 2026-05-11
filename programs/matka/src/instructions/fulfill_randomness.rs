use anchor_lang::prelude::*;
use crate::state::{GameSession, GameState, GAME_SESSION_SEED};
use crate::errors::MatkaError;
use crate::events::RandomnessFulfilled;

#[derive(Accounts)]
pub struct FulfillRandomness<'info> {
    /// CHECK: player pubkey used for PDA derivation only — not signing here
    pub player: UncheckedAccount<'info>,

    #[account(
        mut,
        seeds = [GAME_SESSION_SEED, player.key().as_ref()],
        bump = game_session.bump,
        has_one = player,
    )]
    pub game_session: Account<'info, GameSession>,
}

pub fn handler(ctx: Context<FulfillRandomness>, random_bytes: [u8; 32]) -> Result<()> {
    let game_session = &mut ctx.accounts.game_session;

    // Validate state
    require!(
        game_session.state == GameState::WaitingForVrf,
        MatkaError::VrfNotFulfilled
    );

    let target = game_session.target_number;

    // Determine which card slot gets the target (0, 1, or 2)
    let target_card_index = random_bytes[0] % 3;

    // Generate two decoy numbers ≠ target_number
    let decoy1 = derive_decoy(&random_bytes[1..16], target);
    let decoy2 = derive_decoy_second(&random_bytes[16..32], target, decoy1);

    // Build card layout
    let mut card_layout = [0u8; 3];
    let mut decoy_iter = [decoy1, decoy2].into_iter();
    for (i, slot) in card_layout.iter_mut().enumerate() {
        if i as u8 == target_card_index {
            *slot = target;
        } else {
            *slot = decoy_iter.next().unwrap_or(1);
        }
    }

    game_session.card_layout = card_layout;
    game_session.target_card_index = target_card_index;
    game_session.state = GameState::Playing;

    // Emit card_layout but NOT target_card_index — that stays secret until pick
    emit!(RandomnessFulfilled {
        player: ctx.accounts.player.key(),
        card_layout,
    });

    msg!(
        "VRF fulfilled: player={}, cards=[{},{},{}], target_idx=HIDDEN",
        ctx.accounts.player.key(),
        card_layout[0],
        card_layout[1],
        card_layout[2],
    );

    Ok(())
}

/// Derive a decoy number (1–100) that is != exclude, using a seed slice
fn derive_decoy(seed: &[u8], exclude: u8) -> u8 {
    let mut idx = 0usize;
    loop {
        let candidate = (seed[idx % seed.len()] % 100) + 1;
        if candidate != exclude {
            return candidate;
        }
        idx += 1;
        // Fallback: if exclude == 100 return 99, etc.
        if idx > 200 {
            return if exclude == 1 { 2 } else { exclude - 1 };
        }
    }
}

/// Derive a second decoy that is != exclude AND != first_decoy
fn derive_decoy_second(seed: &[u8], exclude: u8, first_decoy: u8) -> u8 {
    let mut idx = 0usize;
    loop {
        let candidate = (seed[idx % seed.len()] % 100) + 1;
        if candidate != exclude && candidate != first_decoy {
            return candidate;
        }
        idx += 1;
        if idx > 200 {
            // Safe fallback
            for n in 1u8..=100 {
                if n != exclude && n != first_decoy {
                    return n;
                }
            }
            return 1; // unreachable
        }
    }
}
