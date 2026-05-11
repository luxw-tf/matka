use anchor_lang::prelude::*;
use crate::state::{HouseVault, HOUSE_VAULT_SEED};

#[derive(Accounts)]
pub struct InitializeHouse<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,

    #[account(
        init,
        payer = authority,
        space = HouseVault::LEN,
        seeds = [HOUSE_VAULT_SEED],
        bump,
    )]
    pub house_vault: Account<'info, HouseVault>,

    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<InitializeHouse>) -> Result<()> {
    let house_vault = &mut ctx.accounts.house_vault;
    house_vault.authority = ctx.accounts.authority.key();
    house_vault.total_volume = 0;
    house_vault.total_payouts = 0;
    house_vault.bump = ctx.bumps.house_vault;

    msg!("HouseVault initialized. Authority: {}", house_vault.authority);
    Ok(())
}
