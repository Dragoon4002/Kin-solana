//! Prefunded autopay. Payer locks amount*periods; payment k (1..=periods) falls due at
//! start + k*period. Anyone may `collect` due payments to the payee's ATA. Payer may cancel:
//! due -> payee, the rest -> payer. Closed when finished.
use crate::error::KinError;
use crate::util::{close_vault, transfer_in, transfer_out};
use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{Mint, Token, TokenAccount};

#[account]
#[derive(InitSpace)]
pub struct Mandate {
    pub payer: Pubkey,
    pub payee: Pubkey,
    pub mint: Pubkey,
    pub id: u64,
    pub amount: u64,
    pub period: i64,
    pub start: i64,
    pub periods: u32,
    pub paid: u32,
    pub bump: u8,
}

impl Mandate {
    /// Payments due and not yet paid.
    pub fn due(&self, now: i64) -> u32 {
        if now < self.start {
            return 0;
        }
        let elapsed = ((now - self.start) / self.period) as u64; // start<=now, period>0
        (elapsed.min(self.periods as u64) as u32) - self.paid
    }
}

#[event]
pub struct MandateCreated {
    pub mandate: Pubkey,
    pub payer: Pubkey,
    pub payee: Pubkey,
    pub mint: Pubkey,
    pub amount: u64,
    pub period: i64,
    pub periods: u32,
    pub start: i64,
}
#[event]
pub struct MandateCollected {
    pub mandate: Pubkey,
    pub payments: u32,
    pub total: u64,
    pub done: bool,
}
#[event]
pub struct MandateCancelled {
    pub mandate: Pubkey,
    pub to_payee: u64,
    pub to_payer: u64,
}

#[derive(Accounts)]
#[instruction(id: u64)]
pub struct MandateCreate<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    /// CHECK: any wallet; only used as the payout owner.
    pub payee: UncheckedAccount<'info>,
    pub mint: Account<'info, Mint>,
    #[account(init, payer = payer, space = 8 + Mandate::INIT_SPACE,
        seeds = [b"mandate", payer.key().as_ref(), &id.to_le_bytes()], bump)]
    pub mandate: Account<'info, Mandate>,
    #[account(init, payer = payer, associated_token::mint = mint, associated_token::authority = mandate)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = payer)]
    pub payer_ata: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn handle_mandate_create(
    ctx: Context<MandateCreate>,
    id: u64,
    amount: u64,
    period_secs: i64,
    periods: u32,
    start: i64,
) -> Result<()> {
    require!(amount > 0 && periods > 0, KinError::ZeroAmount);
    require!(period_secs > 0 && start >= 0, KinError::BadTimes);
    require!(ctx.accounts.payee.key() != ctx.accounts.payer.key(), KinError::WrongRecipient);
    // timestamps of every payment must fit i64
    (period_secs as i128)
        .checked_mul(periods as i128)
        .and_then(|v| v.checked_add(start as i128))
        .filter(|v| *v <= i64::MAX as i128)
        .ok_or(KinError::Overflow)?;
    let total = amount.checked_mul(periods as u64).ok_or(KinError::Overflow)?;
    let m = &mut ctx.accounts.mandate;
    m.payer = ctx.accounts.payer.key();
    m.payee = ctx.accounts.payee.key();
    m.mint = ctx.accounts.mint.key();
    m.id = id;
    m.amount = amount;
    m.period = period_secs;
    m.start = start;
    m.periods = periods;
    m.paid = 0;
    m.bump = ctx.bumps.mandate;
    transfer_in(
        &ctx.accounts.token_program,
        &ctx.accounts.payer_ata,
        &ctx.accounts.mint,
        &ctx.accounts.vault,
        &ctx.accounts.payer,
        total,
    )?;
    emit!(MandateCreated {
        mandate: m.key(), payer: m.payer, payee: m.payee, mint: m.mint,
        amount, period: period_secs, periods, start,
    });
    Ok(())
}

// ---------- collect (permissionless) ----------
#[derive(Accounts)]
pub struct MandateCollect<'info> {
    /// CHECK: address-constrained to mandate.payer; receives rent when the mandate closes.
    #[account(mut, address = mandate.payer @ KinError::Unauthorized)]
    pub payer: UncheckedAccount<'info>,
    #[account(address = mandate.mint)]
    pub mint: Account<'info, Mint>,
    #[account(mut)]
    pub mandate: Account<'info, Mandate>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = mandate)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, constraint = payee_ata.owner == mandate.payee @ KinError::WrongRecipient)]
    pub payee_ata: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_mandate_collect(ctx: Context<MandateCollect>) -> Result<()> {
    let a = &ctx.accounts;
    let n = a.mandate.due(Clock::get()?.unix_timestamp);
    require!(n > 0, KinError::NothingDue);
    let total = a.mandate.amount.checked_mul(n as u64).ok_or(KinError::Overflow)?;
    let done = a.mandate.paid + n == a.mandate.periods;
    let id = a.mandate.id.to_le_bytes();
    let bump = [a.mandate.bump];
    let seeds: [&[u8]; 4] = [b"mandate", a.mandate.payer.as_ref(), &id, &bump];
    let info = a.mandate.to_account_info();
    let key = a.mandate.key();
    // final payment sweeps the vault (incl. any stray deposits) so it can close
    let pay = if done { a.vault.amount } else { total };
    transfer_out(&a.token_program, &a.vault, &a.mint, &a.payee_ata, &info, &seeds, pay)?;
    if done {
        close_vault(&a.token_program, &a.vault, &a.payer.to_account_info(), &info, &seeds)?;
        ctx.accounts.mandate.close(ctx.accounts.payer.to_account_info())?;
    } else {
        ctx.accounts.mandate.paid += n;
    }
    emit!(MandateCollected { mandate: key, payments: n, total, done });
    Ok(())
}

// ---------- cancel (payer) ----------
#[derive(Accounts)]
pub struct MandateCancel<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(address = mandate.mint)]
    pub mint: Account<'info, Mint>,
    #[account(mut, close = payer, has_one = payer @ KinError::Unauthorized)]
    pub mandate: Account<'info, Mandate>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = mandate)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, constraint = payee_ata.owner == mandate.payee @ KinError::WrongRecipient)]
    pub payee_ata: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = payer)]
    pub payer_ata: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_mandate_cancel(ctx: Context<MandateCancel>) -> Result<()> {
    let a = &ctx.accounts;
    let n = a.mandate.due(Clock::get()?.unix_timestamp);
    let to_payee = a.mandate.amount.checked_mul(n as u64).ok_or(KinError::Overflow)?;
    let to_payer = a.vault.amount.checked_sub(to_payee).ok_or(KinError::Overflow)?;
    let id = a.mandate.id.to_le_bytes();
    let bump = [a.mandate.bump];
    let seeds: [&[u8]; 4] = [b"mandate", a.mandate.payer.as_ref(), &id, &bump];
    let info = a.mandate.to_account_info();
    transfer_out(&a.token_program, &a.vault, &a.mint, &a.payee_ata, &info, &seeds, to_payee)?;
    transfer_out(&a.token_program, &a.vault, &a.mint, &a.payer_ata, &info, &seeds, to_payer)?;
    close_vault(&a.token_program, &a.vault, &a.payer.to_account_info(), &info, &seeds)?;
    emit!(MandateCancelled { mandate: a.mandate.key(), to_payee, to_payer });
    Ok(())
}
