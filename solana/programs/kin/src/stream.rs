//! Linear per-second stream (allowance). Payer funds upfront; payee withdraws what has vested;
//! payer can cancel: vested goes to payee, the rest back to payer.
use crate::error::KinError;
use crate::util::{close_vault, transfer_in, transfer_out};
use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{Mint, Token, TokenAccount};

#[account]
#[derive(InitSpace)]
pub struct Stream {
    pub payer: Pubkey,
    pub payee: Pubkey,
    pub mint: Pubkey,
    pub id: u64,
    pub total: u64,
    pub start: i64,
    pub end: i64,
    pub withdrawn: u64,
    pub bump: u8,
}

impl Stream {
    pub fn accrued(&self, now: i64) -> Result<u64> {
        if now <= self.start {
            return Ok(0);
        }
        if now >= self.end {
            return Ok(self.total);
        }
        let v = (self.total as u128)
            .checked_mul((now - self.start) as u128)
            .ok_or(KinError::Overflow)?
            / ((self.end - self.start) as u128);
        Ok(v as u64) // v < total <= u64::MAX
    }
}

#[event]
pub struct StreamCreated {
    pub stream: Pubkey,
    pub payer: Pubkey,
    pub payee: Pubkey,
    pub mint: Pubkey,
    pub total: u64,
    pub start: i64,
    pub end: i64,
}
#[event]
pub struct StreamWithdrawn {
    pub stream: Pubkey,
    pub amount: u64,
}
#[event]
pub struct StreamCancelled {
    pub stream: Pubkey,
    pub to_payee: u64,
    pub to_payer: u64,
}

// ---------- create ----------
#[derive(Accounts)]
#[instruction(id: u64)]
pub struct StreamCreate<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    /// CHECK: any wallet; only used as the payout owner.
    pub payee: UncheckedAccount<'info>,
    pub mint: Account<'info, Mint>,
    #[account(init, payer = payer, space = 8 + Stream::INIT_SPACE,
        seeds = [b"stream", payer.key().as_ref(), &id.to_le_bytes()], bump)]
    pub stream: Account<'info, Stream>,
    #[account(init, payer = payer, associated_token::mint = mint, associated_token::authority = stream)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = payer)]
    pub payer_ata: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn handle_stream_create(ctx: Context<StreamCreate>, id: u64, total: u64, start: i64, end: i64) -> Result<()> {
    require!(total > 0, KinError::ZeroAmount);
    require!(start >= 0 && end > start, KinError::BadTimes);
    require!(ctx.accounts.payee.key() != ctx.accounts.payer.key(), KinError::WrongRecipient);
    let s = &mut ctx.accounts.stream;
    s.payer = ctx.accounts.payer.key();
    s.payee = ctx.accounts.payee.key();
    s.mint = ctx.accounts.mint.key();
    s.id = id;
    s.total = total;
    s.start = start;
    s.end = end;
    s.withdrawn = 0;
    s.bump = ctx.bumps.stream;
    transfer_in(
        &ctx.accounts.token_program,
        &ctx.accounts.payer_ata,
        &ctx.accounts.mint,
        &ctx.accounts.vault,
        &ctx.accounts.payer,
        total,
    )?;
    emit!(StreamCreated {
        stream: s.key(), payer: s.payer, payee: s.payee, mint: s.mint, total, start, end,
    });
    Ok(())
}

// ---------- withdraw (permissionless crank; pays payee's ATA) ----------
#[derive(Accounts)]
pub struct StreamWithdraw<'info> {
    /// CHECK: address-constrained to stream.payer; receives rent when the stream closes.
    #[account(mut, address = stream.payer @ KinError::Unauthorized)]
    pub payer: UncheckedAccount<'info>,
    #[account(address = stream.mint)]
    pub mint: Account<'info, Mint>,
    #[account(mut)]
    pub stream: Account<'info, Stream>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = stream)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, constraint = payee_ata.owner == stream.payee @ KinError::WrongRecipient)]
    pub payee_ata: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_withdraw(ctx: Context<StreamWithdraw>) -> Result<()> {
    let a = &ctx.accounts;
    let due = a.stream.accrued(Clock::get()?.unix_timestamp)? - a.stream.withdrawn;
    require!(due > 0, KinError::NothingDue);
    let id = a.stream.id.to_le_bytes();
    let bump = [a.stream.bump];
    let seeds: [&[u8]; 4] = [b"stream", a.stream.payer.as_ref(), &id, &bump];
    let info = a.stream.to_account_info();
    let done = a.stream.withdrawn + due == a.stream.total;
    // on completion sweep the whole vault so a donated unit can't block the close
    let pay = if done { a.vault.amount } else { due };
    transfer_out(&a.token_program, &a.vault, &a.mint, &a.payee_ata, &info, &seeds, pay)?;
    let key = a.stream.key();
    if done {
        close_vault(&a.token_program, &a.vault, &a.payer.to_account_info(), &info, &seeds)?;
        // fully paid: close stream account, rent to payer
        ctx.accounts.stream.close(ctx.accounts.payer.to_account_info())?;
    } else {
        ctx.accounts.stream.withdrawn += due;
    }
    emit!(StreamWithdrawn { stream: key, amount: due });
    Ok(())
}

// ---------- cancel (payer) ----------
#[derive(Accounts)]
pub struct StreamCancel<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(address = stream.mint)]
    pub mint: Account<'info, Mint>,
    #[account(mut, close = payer, has_one = payer @ KinError::Unauthorized)]
    pub stream: Account<'info, Stream>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = stream)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, constraint = payee_ata.owner == stream.payee @ KinError::WrongRecipient)]
    pub payee_ata: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = payer)]
    pub payer_ata: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_cancel(ctx: Context<StreamCancel>) -> Result<()> {
    let a = &ctx.accounts;
    let vested = a.stream.accrued(Clock::get()?.unix_timestamp)?;
    let to_payee = vested - a.stream.withdrawn;
    let to_payer = a.vault.amount.checked_sub(to_payee).ok_or(KinError::Overflow)?;
    let id = a.stream.id.to_le_bytes();
    let bump = [a.stream.bump];
    let seeds: [&[u8]; 4] = [b"stream", a.stream.payer.as_ref(), &id, &bump];
    let info = a.stream.to_account_info();
    transfer_out(&a.token_program, &a.vault, &a.mint, &a.payee_ata, &info, &seeds, to_payee)?;
    transfer_out(&a.token_program, &a.vault, &a.mint, &a.payer_ata, &info, &seeds, to_payer)?;
    close_vault(&a.token_program, &a.vault, &a.payer.to_account_info(), &info, &seeds)?;
    emit!(StreamCancelled { stream: a.stream.key(), to_payee, to_payer });
    Ok(())
}
