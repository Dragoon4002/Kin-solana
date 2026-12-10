//! Conditional escrow. One primitive for: earmarked send, invoice (approver), timed/gift send,
//! claim link (throwaway claim key), and refund-on-expiry.
//!
//! Mode A (`to` set):  anyone may crank `escrow_release` once payable; funds go to `to`'s ATA.
//! Mode B (`claim_key` set, `to` default): the claim key signs `escrow_claim` and picks a destination.
//! Payable = now >= unlock_at, not expired, and (no approver | approved | auto-approve time passed).
//! Sender can refund after `expires_at` (required in mode B). Approver can reject (refund) any time.
use crate::error::KinError;
use crate::util::{close_vault, pda_seeds, transfer_in, transfer_out, ACCOUNT_DISC};
use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{Mint, Token, TokenAccount};

#[account]
#[derive(InitSpace)]
pub struct Escrow {
    pub sender: Pubkey,
    pub mint: Pubkey,
    pub to: Pubkey,
    pub claim_key: Pubkey,
    pub approver: Pubkey,
    pub id: u64,
    pub amount: u64,
    pub unlock_at: i64,
    pub expires_at: i64,
    pub auto_approve_at: i64,
    pub approved: bool,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct EscrowArgs {
    pub id: u64,
    pub amount: u64,
    pub to: Pubkey,
    pub claim_key: Pubkey,
    pub approver: Pubkey,
    pub unlock_at: i64,
    pub expires_at: i64,
    pub auto_approve_at: i64,
}

/// `EscrowSettled.kind` values.
pub const RELEASED: u8 = 0;
pub const CLAIMED: u8 = 1;
pub const REFUNDED: u8 = 2;
pub const REJECTED: u8 = 3;

#[event]
pub struct EscrowCreated {
    pub escrow: Pubkey,
    pub sender: Pubkey,
    pub to: Pubkey,
    pub claim_key: Pubkey,
    pub approver: Pubkey,
    pub mint: Pubkey,
    pub amount: u64,
    pub unlock_at: i64,
    pub expires_at: i64,
}
#[event]
pub struct EscrowApproved {
    pub escrow: Pubkey,
}
#[event]
pub struct EscrowSettled {
    pub escrow: Pubkey,
    pub kind: u8,
    pub dest_owner: Pubkey,
    pub amount: u64,
}

fn payable(e: &Escrow, now: i64) -> Result<()> {
    require!(now >= e.unlock_at, KinError::Locked);
    require!(e.expires_at == 0 || now < e.expires_at, KinError::Expired);
    let none = Pubkey::default();
    require!(
        e.approver == none || e.approved || (e.auto_approve_at != 0 && now >= e.auto_approve_at),
        KinError::NotApproved
    );
    Ok(())
}

/// Pay full vault to `dest`, close vault; escrow account closed by `close = sender`.
macro_rules! settle {
    ($ctx:expr, $dest:expr, $dest_owner:expr, $kind:expr) => {{
        let a = &$ctx.accounts;
        pda_seeds!(seeds, b"escrow", a.escrow.sender, a.escrow.id, a.escrow.bump);
        let amount = a.vault.amount;
        let info = a.escrow.to_account_info();
        transfer_out(&a.token_program, &a.vault, &a.mint, $dest, &info, &seeds, amount)?;
        close_vault(&a.token_program, &a.vault, &a.sender.to_account_info(), &info, &seeds)?;
        emit!(EscrowSettled { escrow: a.escrow.key(), kind: $kind, dest_owner: $dest_owner, amount });
    }};
}

// ---------- create ----------
#[derive(Accounts)]
#[instruction(args: EscrowArgs)]
pub struct EscrowCreate<'info> {
    #[account(mut)]
    pub sender: Signer<'info>,
    pub mint: Account<'info, Mint>,
    #[account(init, payer = sender, space = ACCOUNT_DISC + Escrow::INIT_SPACE,
        seeds = [b"escrow", sender.key().as_ref(), &args.id.to_le_bytes()], bump)]
    pub escrow: Account<'info, Escrow>,
    #[account(init, payer = sender, associated_token::mint = mint, associated_token::authority = escrow)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = sender)]
    pub sender_ata: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn handle_escrow_create(ctx: Context<EscrowCreate>, a: EscrowArgs) -> Result<()> {
    let none = Pubkey::default();
    require!(a.amount > 0, KinError::ZeroAmount);
    // exactly one of `to` / `claim_key`
    require!((a.to != none) != (a.claim_key != none), KinError::WrongMode);
    // claim links must be refundable
    require!(a.claim_key == none || a.expires_at != 0, KinError::BadTimes);
    require!(a.expires_at == 0 || a.expires_at > a.unlock_at, KinError::BadTimes);
    require!(a.auto_approve_at == 0 || a.approver != none, KinError::BadTimes);
    require!(
        a.auto_approve_at == 0 || a.expires_at == 0 || a.auto_approve_at < a.expires_at,
        KinError::BadTimes
    );
    require!(a.approver == none || (a.approver != a.to && a.approver != a.claim_key), KinError::Unauthorized);

    let e = &mut ctx.accounts.escrow;
    e.sender = ctx.accounts.sender.key();
    e.mint = ctx.accounts.mint.key();
    e.to = a.to;
    e.claim_key = a.claim_key;
    e.approver = a.approver;
    e.id = a.id;
    e.amount = a.amount;
    e.unlock_at = a.unlock_at;
    e.expires_at = a.expires_at;
    e.auto_approve_at = a.auto_approve_at;
    e.approved = false;
    e.bump = ctx.bumps.escrow;

    transfer_in(
        &ctx.accounts.token_program,
        &ctx.accounts.sender_ata,
        &ctx.accounts.mint,
        &ctx.accounts.vault,
        &ctx.accounts.sender,
        a.amount,
    )?;
    emit!(EscrowCreated {
        escrow: e.key(),
        sender: e.sender,
        to: e.to,
        claim_key: e.claim_key,
        approver: e.approver,
        mint: e.mint,
        amount: e.amount,
        unlock_at: e.unlock_at,
        expires_at: e.expires_at,
    });
    Ok(())
}

// ---------- approve ----------
#[derive(Accounts)]
pub struct EscrowApprove<'info> {
    pub approver: Signer<'info>,
    #[account(mut, has_one = approver @ KinError::Unauthorized)]
    pub escrow: Account<'info, Escrow>,
}

pub fn handle_escrow_approve(ctx: Context<EscrowApprove>) -> Result<()> {
    let e = &mut ctx.accounts.escrow;
    e.approved = true;
    emit!(EscrowApproved { escrow: e.key() });
    Ok(())
}

// ---------- release (mode A, permissionless crank) ----------
#[derive(Accounts)]
pub struct EscrowRelease<'info> {
    /// CHECK: address-constrained to escrow.sender; only receives rent lamports.
    #[account(mut, address = escrow.sender @ KinError::Unauthorized)]
    pub sender: UncheckedAccount<'info>,
    #[account(address = escrow.mint)]
    pub mint: Account<'info, Mint>,
    #[account(mut, close = sender, constraint = escrow.to != Pubkey::default() @ KinError::WrongMode)]
    pub escrow: Account<'info, Escrow>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = escrow)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, constraint = recipient_ata.owner == escrow.to @ KinError::WrongRecipient)]
    pub recipient_ata: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_escrow_release(ctx: Context<EscrowRelease>) -> Result<()> {
    payable(&ctx.accounts.escrow, Clock::get()?.unix_timestamp)?;
    let to = ctx.accounts.escrow.to;
    let dest = &ctx.accounts.recipient_ata;
    settle!(ctx, dest, to, RELEASED);
    Ok(())
}

// ---------- claim (mode B, claim key signs) ----------
#[derive(Accounts)]
pub struct EscrowClaim<'info> {
    pub claim_key: Signer<'info>,
    /// CHECK: address-constrained to escrow.sender; only receives rent lamports.
    #[account(mut, address = escrow.sender @ KinError::Unauthorized)]
    pub sender: UncheckedAccount<'info>,
    #[account(address = escrow.mint)]
    pub mint: Account<'info, Mint>,
    #[account(mut, close = sender, has_one = claim_key @ KinError::Unauthorized,
        constraint = escrow.claim_key != Pubkey::default() @ KinError::WrongMode)]
    pub escrow: Account<'info, Escrow>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = escrow)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint)]
    pub destination: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_escrow_claim(ctx: Context<EscrowClaim>) -> Result<()> {
    payable(&ctx.accounts.escrow, Clock::get()?.unix_timestamp)?;
    let owner = ctx.accounts.destination.owner;
    let dest = &ctx.accounts.destination;
    settle!(ctx, dest, owner, CLAIMED);
    Ok(())
}

// ---------- refund (sender, after expiry) ----------
#[derive(Accounts)]
pub struct EscrowRefund<'info> {
    #[account(mut)]
    pub sender: Signer<'info>,
    #[account(address = escrow.mint)]
    pub mint: Account<'info, Mint>,
    #[account(mut, close = sender, has_one = sender @ KinError::Unauthorized)]
    pub escrow: Account<'info, Escrow>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = escrow)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = sender)]
    pub sender_ata: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_escrow_refund(ctx: Context<EscrowRefund>) -> Result<()> {
    let e = &ctx.accounts.escrow;
    require!(e.expires_at != 0 && Clock::get()?.unix_timestamp >= e.expires_at, KinError::NotExpired);
    let owner = ctx.accounts.sender.key();
    let dest = &ctx.accounts.sender_ata;
    settle!(ctx, dest, owner, REFUNDED);
    Ok(())
}

// ---------- reject (approver sends funds back) ----------
#[derive(Accounts)]
pub struct EscrowReject<'info> {
    pub approver: Signer<'info>,
    /// CHECK: address-constrained to escrow.sender; only receives rent lamports.
    #[account(mut, address = escrow.sender @ KinError::Unauthorized)]
    pub sender: UncheckedAccount<'info>,
    #[account(address = escrow.mint)]
    pub mint: Account<'info, Mint>,
    #[account(mut, close = sender, has_one = approver @ KinError::Unauthorized)]
    pub escrow: Account<'info, Escrow>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = escrow)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = sender)]
    pub sender_ata: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_escrow_reject(ctx: Context<EscrowReject>) -> Result<()> {
    // once approved (or auto-approved) the recipient's payout can't be pulled back
    let e = &ctx.accounts.escrow;
    let now = Clock::get()?.unix_timestamp;
    require!(
        !(e.approved || (e.auto_approve_at != 0 && now >= e.auto_approve_at)),
        KinError::AlreadyApproved
    );
    let owner = ctx.accounts.sender.key();
    let dest = &ctx.accounts.sender_ata;
    settle!(ctx, dest, owner, REJECTED);
    Ok(())
}
