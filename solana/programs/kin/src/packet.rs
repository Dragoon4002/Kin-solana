//! Festival red packet: `total` split into `shares` (1..=50), claimed one share per wallet through a link.
//! The link carries a throwaway claim key (like escrow claim links); the key signs every claim next to the
//! claimer's own wallet, which gets the share and pays for its receipt.
//!
//! Split is fixed at creation, so claim order only picks the next share (no onchain RNG to game):
//! - Equal: program computes `total / shares`; the last share also takes the remainder (no dust).
//! - Random: creator supplies the amounts (client-side crypto-random); program checks count, >= 1 each, exact sum.
//! One claim per wallet: receipt PDA `["receipt", packet, claimer]` (init fails on reuse); the creator can't claim.
//! Last claim pays the rest of the vault, closes vault + packet (rent to creator). After `expires_at` the creator
//! reclaims whatever is left and closes both. Receipts stay as the "who got how much" record.
use crate::error::KinError;
use crate::util::{close_vault, pda_seeds, transfer_in, transfer_out, ACCOUNT_DISC};
use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{Mint, Token, TokenAccount};

/// Max shares per packet.
pub const MAX_SHARES: usize = 50;

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace)]
pub enum PacketMode {
    Equal,
    Random,
}

#[account]
#[derive(InitSpace)]
pub struct Packet {
    pub creator: Pubkey,
    pub mint: Pubkey,
    pub claim_key: Pubkey,
    pub id: u64,
    pub total: u64,
    /// Paid out so far.
    pub paid: u64,
    pub expires_at: i64,
    pub shares: u8,
    pub claimed: u8,
    pub mode: PacketMode,
    pub bump: u8,
    /// Share i goes to the i-th claimer. Only `[..shares]` is used.
    pub amounts: [u64; MAX_SHARES],
}

/// One per (packet, claimer): blocks a second claim and records what they got.
#[account]
#[derive(InitSpace)]
pub struct PacketReceipt {
    pub packet: Pubkey,
    pub claimer: Pubkey,
    pub amount: u64,
    pub index: u8,
}

#[event]
pub struct PacketCreated {
    pub packet: Pubkey,
    pub creator: Pubkey,
    pub mint: Pubkey,
    pub claim_key: Pubkey,
    pub total: u64,
    pub shares: u8,
    pub mode: PacketMode,
    pub expires_at: i64,
}
#[event]
pub struct PacketClaimed {
    pub packet: Pubkey,
    pub claimer: Pubkey,
    pub index: u8,
    pub amount: u64,
}
/// `refunded` = what went back to the creator (0 when the last share was claimed).
#[event]
pub struct PacketClosed {
    pub packet: Pubkey,
    pub refunded: u64,
}

/// Fixed per-share amounts. Equal: remainder on the last share. Random: validated as given.
fn split(total: u64, shares: u8, mode: PacketMode, amounts: &[u64]) -> Result<[u64; MAX_SHARES]> {
    let n = shares as usize;
    require!((1..=MAX_SHARES).contains(&n), KinError::BadSplit);
    let mut out = [0u64; MAX_SHARES];
    match mode {
        PacketMode::Equal => {
            require!(amounts.is_empty(), KinError::BadSplit);
            let base = total / shares as u64;
            require!(base > 0, KinError::BadSplit);
            out[..n].fill(base);
            let rest = base.checked_mul(n as u64 - 1).ok_or(KinError::Overflow)?;
            out[n - 1] = total.checked_sub(rest).ok_or(KinError::Overflow)?;
        }
        PacketMode::Random => {
            require!(amounts.len() == n, KinError::BadSplit);
            let mut sum = 0u64;
            for &a in amounts {
                require!(a > 0, KinError::BadSplit);
                sum = sum.checked_add(a).ok_or(KinError::Overflow)?;
            }
            require!(sum == total, KinError::BadSplit);
            out[..n].copy_from_slice(amounts);
        }
    }
    Ok(out)
}

// ---------- create ----------
#[derive(Accounts)]
#[instruction(id: u64)]
pub struct PacketCreate<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    pub mint: Account<'info, Mint>,
    #[account(init, payer = creator, space = ACCOUNT_DISC + Packet::INIT_SPACE,
        seeds = [b"packet", creator.key().as_ref(), &id.to_le_bytes()], bump)]
    pub packet: Account<'info, Packet>,
    #[account(init, payer = creator, associated_token::mint = mint, associated_token::authority = packet)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = creator)]
    pub creator_ata: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[allow(clippy::too_many_arguments)]
pub fn handle_packet_create(
    ctx: Context<PacketCreate>,
    id: u64,
    total: u64,
    shares: u8,
    mode: PacketMode,
    amounts: Vec<u64>,
    claim_key: Pubkey,
    expires_at: i64,
) -> Result<()> {
    require!(total > 0, KinError::ZeroAmount);
    require!(claim_key != Pubkey::default(), KinError::WrongMode);
    require!(expires_at > Clock::get()?.unix_timestamp, KinError::BadTimes);
    let amts = split(total, shares, mode, &amounts)?;

    let p = &mut ctx.accounts.packet;
    p.creator = ctx.accounts.creator.key();
    p.mint = ctx.accounts.mint.key();
    p.claim_key = claim_key;
    p.id = id;
    p.total = total;
    p.paid = 0;
    p.expires_at = expires_at;
    p.shares = shares;
    p.claimed = 0;
    p.mode = mode;
    p.bump = ctx.bumps.packet;
    p.amounts = amts;

    let a = &ctx.accounts;
    transfer_in(&a.token_program, &a.creator_ata, &a.mint, &a.vault, &a.creator, total)?;
    emit!(PacketCreated {
        packet: a.packet.key(),
        creator: a.packet.creator,
        mint: a.packet.mint,
        claim_key,
        total,
        shares,
        mode,
        expires_at,
    });
    Ok(())
}

// ---------- claim (link key + claimer sign) ----------
#[derive(Accounts)]
pub struct PacketClaim<'info> {
    pub claim_key: Signer<'info>,
    #[account(mut)]
    pub claimer: Signer<'info>,
    /// CHECK: address-constrained to packet.creator; only receives rent lamports on the last claim.
    #[account(mut, address = packet.creator @ KinError::Unauthorized)]
    pub creator: UncheckedAccount<'info>,
    #[account(address = packet.mint)]
    pub mint: Account<'info, Mint>,
    #[account(mut, has_one = claim_key @ KinError::Unauthorized)]
    pub packet: Account<'info, Packet>,
    #[account(init, payer = claimer, space = ACCOUNT_DISC + PacketReceipt::INIT_SPACE,
        seeds = [b"receipt", packet.key().as_ref(), claimer.key().as_ref()], bump)]
    pub receipt: Account<'info, PacketReceipt>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = packet)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = claimer)]
    pub claimer_ata: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handle_packet_claim(ctx: Context<PacketClaim>) -> Result<()> {
    let claimer = ctx.accounts.claimer.key();
    let vault_bal = ctx.accounts.vault.amount;
    let p = &mut ctx.accounts.packet;
    require!(Clock::get()?.unix_timestamp < p.expires_at, KinError::Expired);
    require!(claimer != p.creator, KinError::OwnPacket);
    require!(p.claimed < p.shares, KinError::PacketEmpty);
    let index = p.claimed;
    let last = index + 1 == p.shares;
    // last share sweeps the vault (= its amount, plus anything donated straight into the vault)
    let amount = if last { vault_bal } else { p.amounts[index as usize] };
    p.claimed = index + 1;
    p.paid = p.paid.checked_add(amount).ok_or(KinError::Overflow)?;

    let r = &mut ctx.accounts.receipt;
    r.packet = p.key();
    r.claimer = claimer;
    r.amount = amount;
    r.index = index;

    let a = &ctx.accounts;
    let p = &a.packet;
    pda_seeds!(seeds, b"packet", p.creator, p.id, p.bump);
    let info = p.to_account_info();
    transfer_out(&a.token_program, &a.vault, &a.mint, &a.claimer_ata, &info, &seeds, amount)?;
    emit!(PacketClaimed { packet: p.key(), claimer, index, amount });
    if last {
        let creator = a.creator.to_account_info();
        close_vault(&a.token_program, &a.vault, &creator, &info, &seeds)?;
        p.close(creator)?;
        emit!(PacketClosed { packet: p.key(), refunded: 0 });
    }
    Ok(())
}

// ---------- reclaim (creator, after expiry) ----------
#[derive(Accounts)]
pub struct PacketReclaim<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(address = packet.mint)]
    pub mint: Account<'info, Mint>,
    #[account(mut, close = creator, has_one = creator @ KinError::Unauthorized)]
    pub packet: Account<'info, Packet>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = packet)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = creator)]
    pub creator_ata: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_packet_reclaim(ctx: Context<PacketReclaim>) -> Result<()> {
    let a = &ctx.accounts;
    let p = &a.packet;
    require!(Clock::get()?.unix_timestamp >= p.expires_at, KinError::NotExpired);
    pda_seeds!(seeds, b"packet", p.creator, p.id, p.bump);
    let info = p.to_account_info();
    let refunded = a.vault.amount;
    transfer_out(&a.token_program, &a.vault, &a.mint, &a.creator_ata, &info, &seeds, refunded)?;
    close_vault(&a.token_program, &a.vault, &a.creator.to_account_info(), &info, &seeds)?;
    emit!(PacketClosed { packet: p.key(), refunded });
    Ok(())
}
