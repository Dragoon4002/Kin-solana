use crate::error::KinError;
use anchor_lang::prelude::*;

/// handle -> owner. Permanent: no release/transfer.
#[account]
#[derive(InitSpace)]
pub struct NameRecord {
    pub owner: Pubkey,
}

/// owner -> handle. Enforces one handle per wallet.
#[account]
#[derive(InitSpace)]
pub struct OwnerRecord {
    #[max_len(20)]
    pub handle: String,
}

#[event]
pub struct NameClaimed {
    pub owner: Pubkey,
    pub handle: String,
}

#[derive(Accounts)]
#[instruction(handle: String)]
pub struct ClaimName<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(init, payer = owner, space = 8 + NameRecord::INIT_SPACE,
        seeds = [b"name", handle.as_bytes()], bump)]
    pub name: Account<'info, NameRecord>,
    #[account(init, payer = owner, space = 8 + OwnerRecord::INIT_SPACE,
        seeds = [b"owner", owner.key().as_ref()], bump)]
    pub owner_record: Account<'info, OwnerRecord>,
    pub system_program: Program<'info, System>,
}

/// 3..=20 chars of [a-z0-9_]; lowercase only so seeds are canonical.
pub fn valid_handle(h: &str) -> bool {
    (3..=20).contains(&h.len())
        && h.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_')
}

pub fn handle_claim_name(ctx: Context<ClaimName>, handle: String) -> Result<()> {
    require!(valid_handle(&handle), KinError::InvalidHandle);
    ctx.accounts.name.owner = ctx.accounts.owner.key();
    ctx.accounts.owner_record.handle = handle.clone();
    emit!(NameClaimed { owner: ctx.accounts.owner.key(), handle });
    Ok(())
}
