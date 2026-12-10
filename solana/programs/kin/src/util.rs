//! Shared helpers: vault token CPIs, PDA signer seeds, remaining-accounts loading.
use anchor_lang::prelude::*;
use anchor_spl::token::{self, CloseAccount, Mint, Token, TokenAccount, TransferChecked};

/// Anchor account discriminator size; every `space = ACCOUNT_DISC + T::INIT_SPACE`.
pub const ACCOUNT_DISC: usize = 8;

/// Basis points in 100%.
pub const BPS_TOTAL: u32 = 10_000;

pub const SECS_PER_DAY: i64 = 24 * 3600;

/// Bind `$seeds: [&[u8]; 4]` = `[prefix, owner, id_le, bump]`, the layout of every PDA in this
/// program (`<prefix>/<creator>/<id>`). Declares the backing locals in the caller's scope.
macro_rules! pda_seeds {
    ($seeds:ident, $prefix:expr, $owner:expr, $id:expr, $bump:expr) => {
        let id_le = $id.to_le_bytes();
        let bump_arr = [$bump];
        let $seeds: [&[u8]; 4] = [$prefix, $owner.as_ref(), &id_le, &bump_arr];
    };
}
pub(crate) use pda_seeds;

/// User-signed transfer into a vault.
pub fn transfer_in<'info>(
    token_program: &Program<'info, Token>,
    from: &Account<'info, TokenAccount>,
    mint: &Account<'info, Mint>,
    to: &Account<'info, TokenAccount>,
    authority: &Signer<'info>,
    amount: u64,
) -> Result<()> {
    token::transfer_checked(
        CpiContext::new(
            token_program.key(),
            TransferChecked {
                from: from.to_account_info(),
                mint: mint.to_account_info(),
                to: to.to_account_info(),
                authority: authority.to_account_info(),
            },
        ),
        amount,
        mint.decimals,
    )
}

/// Vault -> destination, signed by the PDA that owns the vault.
pub fn transfer_out<'info>(
    token_program: &Program<'info, Token>,
    vault: &Account<'info, TokenAccount>,
    mint: &Account<'info, Mint>,
    to: &Account<'info, TokenAccount>,
    pda: &AccountInfo<'info>,
    seeds: &[&[u8]],
    amount: u64,
) -> Result<()> {
    if amount == 0 {
        return Ok(());
    }
    token::transfer_checked(
        CpiContext::new_with_signer(
            token_program.key(),
            TransferChecked {
                from: vault.to_account_info(),
                mint: mint.to_account_info(),
                to: to.to_account_info(),
                authority: pda.clone(),
            },
            &[seeds],
        ),
        amount,
        mint.decimals,
    )
}

/// Close an empty vault, rent to `rent_to`.
pub fn close_vault<'info>(
    token_program: &Program<'info, Token>,
    vault: &Account<'info, TokenAccount>,
    rent_to: &AccountInfo<'info>,
    pda: &AccountInfo<'info>,
    seeds: &[&[u8]],
) -> Result<()> {
    token::close_account(CpiContext::new_with_signer(
        token_program.key(),
        CloseAccount {
            account: vault.to_account_info(),
            destination: rent_to.clone(),
            authority: pda.clone(),
        },
        &[seeds],
    ))
}

/// Load token accounts from `remaining_accounts`: one per owner, in order, all of `mint`.
pub fn load_atas<'info>(
    rem: &'info [AccountInfo<'info>],
    mint: &Pubkey,
    owners: &[Pubkey],
) -> Result<Vec<Account<'info, TokenAccount>>> {
    require!(rem.len() == owners.len(), crate::error::KinError::BadAccounts);
    let mut out = Vec::with_capacity(owners.len());
    for (info, owner) in rem.iter().zip(owners) {
        let a = Account::<TokenAccount>::try_from(info)?;
        require!(a.mint == *mint && a.owner == *owner, crate::error::KinError::WrongRecipient);
        out.push(a);
    }
    Ok(out)
}
