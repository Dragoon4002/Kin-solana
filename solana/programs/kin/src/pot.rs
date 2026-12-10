//! Family pot. Anyone contributes; whenever the vault holds >= target, each full multiple of
//! `target` is split to the beneficiaries by bps and the round advances (excess carries over).
//! Creator or any beneficiary may close: remaining balance is split the same way.
//! Beneficiary ATAs are passed as `remaining_accounts` (in beneficiary order) when paying out.
use crate::error::KinError;
use crate::util::{close_vault, load_atas, pda_seeds, transfer_in, transfer_out, ACCOUNT_DISC, BPS_TOTAL};
use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{Mint, Token, TokenAccount};

/// Max beneficiaries per pot.
pub const MAX_BEN: usize = 5;

#[account]
#[derive(InitSpace)]
pub struct Pot {
    pub creator: Pubkey,
    pub mint: Pubkey,
    pub id: u64,
    pub target: u64,
    pub round: u64,
    pub n: u8,
    pub bens: [Pubkey; MAX_BEN],
    pub bps: [u16; MAX_BEN],
    pub bump: u8,
}

#[event]
pub struct PotCreated {
    pub pot: Pubkey,
    pub creator: Pubkey,
    pub mint: Pubkey,
    pub target: u64,
    pub bens: Vec<Pubkey>,
    pub bps: Vec<u16>,
}
#[event]
pub struct PotContributed {
    pub pot: Pubkey,
    pub contributor: Pubkey,
    pub round: u64,
    pub amount: u64,
}
#[event]
pub struct PotPaid {
    pub pot: Pubkey,
    pub round: u64,
    pub amount: u64,
}
#[event]
pub struct PotClosed {
    pub pot: Pubkey,
    pub amount: u64,
}

/// Split `amount` by bps from the vault to the beneficiary ATAs (`rem`, beneficiary order).
/// The last beneficiary takes the remainder so rounding dust never stays in the vault.
fn pay_split<'info>(
    pot: &Account<'info, Pot>,
    token_program: &Program<'info, Token>,
    vault: &Account<'info, TokenAccount>,
    mint: &Account<'info, Mint>,
    rem: &'info [AccountInfo<'info>],
    amount: u64,
) -> Result<()> {
    let n = pot.n as usize;
    let atas = load_atas(rem, &pot.mint, &pot.bens[..n])?;
    pda_seeds!(seeds, b"pot", pot.creator, pot.id, pot.bump);
    let info = pot.to_account_info();
    let mut sent = 0u64;
    for (i, ata) in atas.iter().enumerate() {
        let share = if i == n - 1 {
            amount - sent
        } else {
            ((amount as u128) * (pot.bps[i] as u128) / BPS_TOTAL as u128) as u64 // <= amount
        };
        sent += share;
        transfer_out(token_program, vault, mint, ata, &info, &seeds, share)?;
    }
    Ok(())
}

// ---------- create ----------
#[derive(Accounts)]
#[instruction(id: u64)]
pub struct PotCreate<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    pub mint: Account<'info, Mint>,
    #[account(init, payer = creator, space = ACCOUNT_DISC + Pot::INIT_SPACE,
        seeds = [b"pot", creator.key().as_ref(), &id.to_le_bytes()], bump)]
    pub pot: Account<'info, Pot>,
    #[account(init, payer = creator, associated_token::mint = mint, associated_token::authority = pot)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn handle_pot_create(ctx: Context<PotCreate>, id: u64, target: u64, bens: Vec<Pubkey>, bps: Vec<u16>) -> Result<()> {
    require!(target > 0, KinError::ZeroAmount);
    require!(!bens.is_empty() && bens.len() <= MAX_BEN && bens.len() == bps.len(), KinError::BadSplit);
    let mut sum = 0u32;
    for (b, p) in bens.iter().zip(&bps) {
        require!(*p > 0 && *b != Pubkey::default(), KinError::BadSplit);
        sum += *p as u32;
    }
    require!(sum == BPS_TOTAL, KinError::BadSplit);
    let p = &mut ctx.accounts.pot;
    p.creator = ctx.accounts.creator.key();
    p.mint = ctx.accounts.mint.key();
    p.id = id;
    p.target = target;
    p.round = 0;
    p.n = bens.len() as u8;
    p.bump = ctx.bumps.pot;
    p.bens = [Pubkey::default(); MAX_BEN];
    p.bps = [0; MAX_BEN];
    p.bens[..bens.len()].copy_from_slice(&bens);
    p.bps[..bps.len()].copy_from_slice(&bps);
    emit!(PotCreated { pot: p.key(), creator: p.creator, mint: p.mint, target, bens, bps });
    Ok(())
}

// ---------- contribute (anyone) ----------
#[derive(Accounts)]
pub struct PotContribute<'info> {
    pub contributor: Signer<'info>,
    #[account(address = pot.mint)]
    pub mint: Account<'info, Mint>,
    #[account(mut)]
    pub pot: Account<'info, Pot>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = pot)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = contributor)]
    pub contributor_ata: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_pot_contribute<'info>(mut ctx: Context<'info, PotContribute<'info>>, amount: u64) -> Result<()> {
    require!(amount > 0, KinError::ZeroAmount);
    let a = &mut ctx.accounts;
    transfer_in(&a.token_program, &a.contributor_ata, &a.mint, &a.vault, &a.contributor, amount)?;
    a.vault.reload()?;
    emit!(PotContributed { pot: a.pot.key(), contributor: a.contributor.key(), round: a.pot.round, amount });
    let n = a.vault.amount / a.pot.target;
    if n == 0 {
        return Ok(());
    }
    let payout = n.checked_mul(a.pot.target).ok_or(KinError::Overflow)?;
    pay_split(&a.pot, &a.token_program, &a.vault, &a.mint, ctx.remaining_accounts, payout)?;
    emit!(PotPaid { pot: a.pot.key(), round: a.pot.round, amount: payout });
    a.pot.round = a.pot.round.checked_add(n).ok_or(KinError::Overflow)?;
    Ok(())
}

// ---------- close (creator or beneficiary) ----------
#[derive(Accounts)]
pub struct PotClose<'info> {
    pub closer: Signer<'info>,
    /// CHECK: address-constrained to pot.creator; only receives rent lamports.
    #[account(mut, address = pot.creator @ KinError::Unauthorized)]
    pub creator: UncheckedAccount<'info>,
    #[account(address = pot.mint)]
    pub mint: Account<'info, Mint>,
    #[account(mut, close = creator)]
    pub pot: Account<'info, Pot>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = pot)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_pot_close<'info>(ctx: Context<'info, PotClose<'info>>) -> Result<()> {
    let a = &ctx.accounts;
    let k = a.closer.key();
    let p = &a.pot;
    require!(k == p.creator || p.bens[..p.n as usize].contains(&k), KinError::Unauthorized);
    let amount = a.vault.amount;
    pay_split(p, &a.token_program, &a.vault, &a.mint, ctx.remaining_accounts, amount)?;
    pda_seeds!(seeds, b"pot", p.creator, p.id, p.bump);
    close_vault(&a.token_program, &a.vault, &a.creator.to_account_info(), &p.to_account_info(), &seeds)?;
    emit!(PotClosed { pot: p.key(), amount });
    Ok(())
}
