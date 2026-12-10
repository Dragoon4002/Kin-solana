//! Savings circle (ROSCA), up to 12 members. Creator fixes contribution, size, period and a
//! per-member deposit (>= contribution * (n-1), so a deposit always covers every later round).
//! Members `join` in order (join order = payout order) and the circle starts when full.
//! Each round every member `pay`s; `settle` (permissionless, once the period passed or all paid)
//! pays the pot to members[round]. Unpaid members are marked defaulted: their deposit covers the
//! missed share, they forfeit their own payout, and at the end their leftover deposit and the
//! forfeited pots are split among honest members. Honest members get their deposit back.
//! Before start members may `leave` and are refunded.
use crate::error::KinError;
use crate::util::{close_vault, load_atas, pda_seeds, transfer_in, transfer_out, ACCOUNT_DISC, SECS_PER_DAY};
use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{Mint, Token, TokenAccount};

pub const MAX_MEMBERS: usize = 12;

/// 90 days: bounds how long a stuck round can hold deposits.
pub const MAX_PERIOD_SECS: i64 = 90 * SECS_PER_DAY;

#[account]
#[derive(InitSpace)]
pub struct Circle {
    pub creator: Pubkey,
    pub mint: Pubkey,
    pub id: u64,
    pub contribution: u64,
    pub deposit: u64,
    pub period: i64,
    pub round_start: i64,
    pub n: u8,
    pub joined: u8,
    pub round: u8,
    pub paid_count: u8,
    pub started: bool,
    pub bump: u8,
    pub members: [Pubkey; MAX_MEMBERS],
    pub paid: [bool; MAX_MEMBERS],
    pub defaulted: [bool; MAX_MEMBERS],
    pub dep: [u64; MAX_MEMBERS],
}

impl Circle {
    fn index_of(&self, k: &Pubkey, upto: u8) -> Option<usize> {
        self.members[..upto as usize].iter().position(|m| m == k)
    }
}

#[event]
pub struct CircleCreated {
    pub circle: Pubkey,
    pub creator: Pubkey,
    pub mint: Pubkey,
    pub contribution: u64,
    pub deposit: u64,
    pub period: i64,
    pub members_n: u8,
}
#[event]
pub struct CircleJoined {
    pub circle: Pubkey,
    pub member: Pubkey,
    pub slot: u8,
}
#[event]
pub struct CircleLeft {
    pub circle: Pubkey,
    pub member: Pubkey,
    pub refund: u64,
}
#[event]
pub struct CircleStarted {
    pub circle: Pubkey,
    pub round_start: i64,
}
#[event]
pub struct CirclePaid {
    pub circle: Pubkey,
    pub member: Pubkey,
    pub round: u8,
}
#[event]
pub struct CircleDefaulted {
    pub circle: Pubkey,
    pub member: Pubkey,
    pub round: u8,
    pub covered: u64,
}
#[event]
pub struct CircleSettled {
    pub circle: Pubkey,
    pub round: u8,
    pub payee: Pubkey,
    pub amount: u64,
    pub forfeited: bool,
}
#[event]
pub struct CircleEnded {
    pub circle: Pubkey,
    pub shared: u64,
}

// ---------- create (creator takes slot 0 and deposits) ----------
#[derive(Accounts)]
#[instruction(id: u64)]
pub struct CircleCreate<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    pub mint: Account<'info, Mint>,
    #[account(init, payer = creator, space = ACCOUNT_DISC + Circle::INIT_SPACE,
        seeds = [b"circle", creator.key().as_ref(), &id.to_le_bytes()], bump)]
    pub circle: Account<'info, Circle>,
    #[account(init, payer = creator, associated_token::mint = mint, associated_token::authority = circle)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = creator)]
    pub creator_ata: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn handle_circle_create(
    ctx: Context<CircleCreate>,
    id: u64,
    contribution: u64,
    members_n: u8,
    period_secs: i64,
    deposit: u64,
) -> Result<()> {
    require!(contribution > 0, KinError::ZeroAmount);
    require!(members_n >= 2 && members_n as usize <= MAX_MEMBERS, KinError::BadTerms);
    require!(period_secs > 0 && period_secs <= MAX_PERIOD_SECS, KinError::BadTimes);
    // round pot must fit; deposit must cover every later contribution
    contribution.checked_mul(members_n as u64).ok_or(KinError::Overflow)?;
    require!(deposit >= contribution * (members_n as u64 - 1), KinError::BadTerms);
    let c = &mut ctx.accounts.circle;
    c.creator = ctx.accounts.creator.key();
    c.mint = ctx.accounts.mint.key();
    c.id = id;
    c.contribution = contribution;
    c.deposit = deposit;
    c.period = period_secs;
    c.n = members_n;
    c.bump = ctx.bumps.circle;
    c.members[0] = c.creator;
    c.dep[0] = deposit;
    c.joined = 1;
    transfer_in(
        &ctx.accounts.token_program,
        &ctx.accounts.creator_ata,
        &ctx.accounts.mint,
        &ctx.accounts.vault,
        &ctx.accounts.creator,
        deposit,
    )?;
    emit!(CircleCreated {
        circle: c.key(), creator: c.creator, mint: c.mint, contribution, deposit, period: period_secs, members_n,
    });
    emit!(CircleJoined { circle: c.key(), member: c.creator, slot: 0 });
    Ok(())
}

// ---------- join ----------
#[derive(Accounts)]
pub struct CircleJoin<'info> {
    pub member: Signer<'info>,
    #[account(address = circle.mint)]
    pub mint: Account<'info, Mint>,
    #[account(mut)]
    pub circle: Account<'info, Circle>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = circle)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = member)]
    pub member_ata: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_circle_join(mut ctx: Context<CircleJoin>) -> Result<()> {
    let a = &mut ctx.accounts;
    let c = &mut a.circle;
    require!(!c.started, KinError::AlreadyStarted);
    require!(c.joined < c.n, KinError::Full);
    let k = a.member.key();
    require!(c.index_of(&k, c.joined).is_none(), KinError::AlreadyJoined);
    let slot = c.joined;
    c.members[slot as usize] = k;
    c.dep[slot as usize] = c.deposit;
    c.joined += 1;
    emit!(CircleJoined { circle: c.key(), member: k, slot });
    if c.joined == c.n {
        c.started = true;
        c.round_start = Clock::get()?.unix_timestamp;
        emit!(CircleStarted { circle: c.key(), round_start: c.round_start });
    }
    transfer_in(&a.token_program, &a.member_ata, &a.mint, &a.vault, &a.member, c.deposit)
}

// ---------- leave (before start) ----------
#[derive(Accounts)]
pub struct CircleLeave<'info> {
    #[account(mut)]
    pub member: Signer<'info>,
    /// CHECK: address-constrained to circle.creator; only receives rent lamports.
    #[account(mut, address = circle.creator @ KinError::Unauthorized)]
    pub creator: UncheckedAccount<'info>,
    #[account(address = circle.mint)]
    pub mint: Account<'info, Mint>,
    #[account(mut)]
    pub circle: Account<'info, Circle>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = circle)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = member)]
    pub member_ata: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_circle_leave(ctx: Context<CircleLeave>) -> Result<()> {
    let a = &ctx.accounts;
    let c = &a.circle;
    require!(!c.started, KinError::AlreadyStarted);
    let k = a.member.key();
    let i = c.index_of(&k, c.joined).ok_or(KinError::NotMember)?;
    let refund = c.dep[i];
    pda_seeds!(seeds, b"circle", c.creator, c.id, c.bump);
    let info = c.to_account_info();
    transfer_out(&a.token_program, &a.vault, &a.mint, &a.member_ata, &info, &seeds, refund)?;
    let key = c.key();
    let last = c.joined == 1;
    if last {
        close_vault(&a.token_program, &a.vault, &a.creator.to_account_info(), &info, &seeds)?;
        ctx.accounts.circle.close(ctx.accounts.creator.to_account_info())?;
    } else {
        let c = &mut ctx.accounts.circle;
        let j = c.joined as usize;
        for s in i..j - 1 {
            c.members[s] = c.members[s + 1];
            c.dep[s] = c.dep[s + 1];
        }
        c.members[j - 1] = Pubkey::default();
        c.dep[j - 1] = 0;
        c.joined -= 1;
    }
    emit!(CircleLeft { circle: key, member: k, refund });
    Ok(())
}

// ---------- pay ----------
#[derive(Accounts)]
pub struct CirclePay<'info> {
    pub member: Signer<'info>,
    #[account(address = circle.mint)]
    pub mint: Account<'info, Mint>,
    #[account(mut)]
    pub circle: Account<'info, Circle>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = circle)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = member)]
    pub member_ata: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_circle_pay(mut ctx: Context<CirclePay>, round: u8) -> Result<()> {
    let a = &mut ctx.accounts;
    let c = &mut a.circle;
    require!(c.started, KinError::NotActive);
    require!(round == c.round, KinError::WrongRound);
    let k = a.member.key();
    let i = c.index_of(&k, c.n).ok_or(KinError::NotMember)?;
    require!(!c.defaulted[i], KinError::IsDefaulted);
    require!(!c.paid[i], KinError::AlreadyPaid);
    c.paid[i] = true;
    c.paid_count += 1;
    emit!(CirclePaid { circle: c.key(), member: k, round });
    transfer_in(&a.token_program, &a.member_ata, &a.mint, &a.vault, &a.member, c.contribution)
}

// ---------- settle (permissionless) ----------
#[derive(Accounts)]
pub struct CircleSettle<'info> {
    /// CHECK: address-constrained to circle.creator; only receives rent lamports.
    #[account(mut, address = circle.creator @ KinError::Unauthorized)]
    pub creator: UncheckedAccount<'info>,
    #[account(address = circle.mint)]
    pub mint: Account<'info, Mint>,
    #[account(mut)]
    pub circle: Account<'info, Circle>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = circle)]
    pub vault: Account<'info, TokenAccount>,
    /// ATA of members[round] (owner checked in handler).
    #[account(mut, token::mint = mint)]
    pub payee_ata: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

/// Settle round `round`: pay the pot to `members[round]` (unless that member defaulted).
///
/// Slashing invariants:
/// - A member who did not `pay` is marked defaulted; their deposit (`dep[i]`) covers up to one
///   `contribution` and is added to the pot, so honest payees are always paid in full
///   (`deposit >= contribution * (n-1)` guarantees cover for every later round).
/// - A defaulted payee forfeits: the pot stays in the vault instead of being paid out.
/// - On the final round, honest members get their remaining `dep` back, then whatever is left in
///   the vault (slashed leftovers + forfeited pots) is split equally among honest members, last
///   one taking the remainder. If everyone defaulted, it is split among all members.
///
/// Final round also needs `remaining_accounts` = one ATA per member, in slot order (`members[0..n]`).
pub fn handle_circle_settle<'info>(ctx: Context<'info, CircleSettle<'info>>, round: u8) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let c = &mut ctx.accounts.circle;
    require!(c.started, KinError::NotActive);
    require!(round == c.round, KinError::WrongRound);
    let n = c.n as usize;
    let ends = c.round_start.checked_add(c.period).ok_or(KinError::Overflow)?;
    require!(now >= ends || c.paid_count == c.n, KinError::RoundNotOver);
    let payee = c.members[round as usize];
    require!(ctx.accounts.payee_ata.owner == payee, KinError::WrongRecipient);

    let mut pot = (c.paid_count as u64).checked_mul(c.contribution).ok_or(KinError::Overflow)?;
    for i in 0..n {
        if c.paid[i] {
            continue;
        }
        let covered = c.dep[i].min(c.contribution);
        c.dep[i] -= covered;
        pot = pot.checked_add(covered).ok_or(KinError::Overflow)?;
        c.defaulted[i] = true;
        emit!(CircleDefaulted { circle: c.key(), member: c.members[i], round, covered });
    }
    c.paid = [false; MAX_MEMBERS];
    c.paid_count = 0;
    let forfeited = c.defaulted[round as usize];
    c.round += 1;
    c.round_start = now;
    let last = c.round == c.n;

    let c = &ctx.accounts.circle;
    let a = &ctx.accounts;
    pda_seeds!(seeds, b"circle", c.creator, c.id, c.bump);
    let info = c.to_account_info();
    if !forfeited {
        transfer_out(&a.token_program, &a.vault, &a.mint, &a.payee_ata, &info, &seeds, pot)?;
    }
    emit!(CircleSettled { circle: c.key(), round, payee, amount: pot, forfeited });
    if !last {
        return Ok(());
    }

    // final round: see invariants above
    let atas = load_atas(ctx.remaining_accounts, &c.mint, &c.members[..n])?;
    for (i, ata) in atas.iter().enumerate() {
        if !c.defaulted[i] {
            transfer_out(&a.token_program, &a.vault, &a.mint, ata, &info, &seeds, c.dep[i])?;
        }
    }
    let mut vault = a.vault.clone();
    vault.reload()?;
    let left = vault.amount;
    let honest: Vec<usize> = (0..n).filter(|i| !c.defaulted[*i]).collect();
    let winners = if honest.is_empty() { (0..n).collect() } else { honest };
    let share = left / winners.len() as u64;
    let mut sent = 0u64;
    for (j, i) in winners.iter().enumerate() {
        let v = if j == winners.len() - 1 { left - sent } else { share };
        sent += v;
        transfer_out(&a.token_program, &a.vault, &a.mint, &atas[*i], &info, &seeds, v)?;
    }
    close_vault(&a.token_program, &a.vault, &a.creator.to_account_info(), &info, &seeds)?;
    emit!(CircleEnded { circle: c.key(), shared: left });
    ctx.accounts.circle.close(ctx.accounts.creator.to_account_info())?;
    Ok(())
}
