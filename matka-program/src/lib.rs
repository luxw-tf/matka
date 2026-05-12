use anchor_lang::prelude::*;
use anchor_lang::system_program;

declare_id!("HJRCfSzGTEskRw9J9ahcFYi3mQkh3wuHD5xPJUGzvP4V");

pub const HOUSE_VAULT_SEED: &[u8] = b"house_vault";

#[program]
pub mod matka {
    use super::*;

    pub fn initialize_house(ctx: Context<InitializeHouse>) -> Result<()> {
        let vault = &mut ctx.accounts.house_vault;
        vault.authority = ctx.accounts.authority.key();
        vault.bump = ctx.bumps.house_vault;
        msg!("House vault initialized: {}", ctx.accounts.house_vault.key());
        Ok(())
    }

    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        let cpi_ctx = CpiContext::new(
            ctx.accounts.system_program.to_account_info(),
            system_program::Transfer {
                from: ctx.accounts.player.to_account_info(),
                to: ctx.accounts.house_vault.to_account_info(),
            },
        );
        system_program::transfer(cpi_ctx, amount)?;

        emit!(DepositEvent {
            player: ctx.accounts.player.key(),
            amount,
            timestamp: Clock::get()?.unix_timestamp,
        });

        Ok(())
    }

    pub fn withdraw(ctx: Context<Withdraw>, amount: u64) -> Result<()> {
        require!(
            ctx.accounts.house_vault.to_account_info().lamports() >= amount,
            MatkaError::InsufficientFunds
        );

        // Direct lamport manipulation — sub_lamports/add_lamports is the correct
        // pattern for transferring SOL out of a data-carrying program PDA.
        ctx.accounts.house_vault.sub_lamports(amount)?;
        ctx.accounts.player.add_lamports(amount)?;

        emit!(WithdrawEvent {
            player: ctx.accounts.player.key(),
            amount,
            timestamp: Clock::get()?.unix_timestamp,
        });

        Ok(())
    }
}

#[account]
pub struct HouseVault {
    pub authority: Pubkey,
    pub bump: u8,
}

impl HouseVault {
    pub const LEN: usize = 8 + 32 + 1;
}

#[derive(Accounts)]
pub struct InitializeHouse<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,

    #[account(
        init,
        payer = authority,
        space = HouseVault::LEN,
        seeds = [HOUSE_VAULT_SEED],
        bump
    )]
    pub house_vault: Account<'info, HouseVault>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Deposit<'info> {
    #[account(mut)]
    pub player: Signer<'info>,

    #[account(
        mut,
        seeds = [HOUSE_VAULT_SEED],
        bump = house_vault.bump
    )]
    pub house_vault: Account<'info, HouseVault>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Withdraw<'info> {
    // Only the backend/authority can sign a withdrawal
    #[account(mut)]
    pub authority: Signer<'info>,

    #[account(
        mut,
        seeds = [HOUSE_VAULT_SEED],
        bump = house_vault.bump,
        has_one = authority @ MatkaError::Unauthorized
    )]
    pub house_vault: Account<'info, HouseVault>,

    /// CHECK: The player receiving the funds (does not need to sign)
    #[account(mut)]
    pub player: UncheckedAccount<'info>,
}

#[error_code]
pub enum MatkaError {
    #[msg("House vault has insufficient funds to cover withdrawal")]
    InsufficientFunds,
    #[msg("Only the house authority can authorize withdrawals")]
    Unauthorized,
}

#[event]
pub struct DepositEvent {
    pub player: Pubkey,
    pub amount: u64,
    pub timestamp: i64,
}

#[event]
pub struct WithdrawEvent {
    pub player: Pubkey,
    pub amount: u64,
    pub timestamp: i64,
}
