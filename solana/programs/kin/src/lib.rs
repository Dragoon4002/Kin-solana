//! Kin: names, conditional escrow (also gift links / invoices / earmarks), streams, pots,
//! savings circles, mandates and red packets. This file only dispatches to the per-module handlers.
//! Every module is laid out: consts, state, events, helpers, then accounts + handler per ix.
//! No admin, no upgrade-by-design (revoke upgrade authority after deploy). Classic SPL Token only.
pub mod circle;
pub mod error;
pub mod escrow;
pub mod mandate;
pub mod names;
pub mod packet;
pub mod pot;
pub mod stream;
pub mod util;

use anchor_lang::prelude::*;

pub use circle::*;
pub use escrow::*;
pub use mandate::*;
pub use names::*;
pub use packet::*;
pub use pot::*;
pub use stream::*;

declare_id!("8BS7dSf31zsGmfFAtoW9JFNPxuYQEL86Paxa5A9iW4wY");

#[program]
pub mod kin {
    use super::*;

    // ---- names ----
    pub fn claim_name(ctx: Context<ClaimName>, handle: String) -> Result<()> {
        names::handle_claim_name(ctx, handle)
    }

    // ---- escrow ----
    pub fn escrow_create(ctx: Context<EscrowCreate>, args: EscrowArgs) -> Result<()> {
        escrow::handle_escrow_create(ctx, args)
    }
    pub fn escrow_approve(ctx: Context<EscrowApprove>) -> Result<()> {
        escrow::handle_escrow_approve(ctx)
    }
    pub fn escrow_release(ctx: Context<EscrowRelease>) -> Result<()> {
        escrow::handle_escrow_release(ctx)
    }
    pub fn escrow_claim(ctx: Context<EscrowClaim>) -> Result<()> {
        escrow::handle_escrow_claim(ctx)
    }
    pub fn escrow_refund(ctx: Context<EscrowRefund>) -> Result<()> {
        escrow::handle_escrow_refund(ctx)
    }
    pub fn escrow_reject(ctx: Context<EscrowReject>) -> Result<()> {
        escrow::handle_escrow_reject(ctx)
    }

    // ---- stream ----
    pub fn stream_create(
        ctx: Context<StreamCreate>,
        id: u64,
        total: u64,
        start: i64,
        end: i64,
    ) -> Result<()> {
        stream::handle_stream_create(ctx, id, total, start, end)
    }
    pub fn stream_withdraw(ctx: Context<StreamWithdraw>) -> Result<()> {
        stream::handle_stream_withdraw(ctx)
    }
    pub fn stream_cancel(ctx: Context<StreamCancel>) -> Result<()> {
        stream::handle_stream_cancel(ctx)
    }

    // ---- pot ----
    pub fn pot_create(ctx: Context<PotCreate>, id: u64, target: u64, bens: Vec<Pubkey>, bps: Vec<u16>) -> Result<()> {
        pot::handle_pot_create(ctx, id, target, bens, bps)
    }
    pub fn pot_contribute<'info>(ctx: Context<'info, PotContribute<'info>>, amount: u64) -> Result<()> {
        pot::handle_pot_contribute(ctx, amount)
    }
    pub fn pot_close<'info>(ctx: Context<'info, PotClose<'info>>) -> Result<()> {
        pot::handle_pot_close(ctx)
    }

    // ---- circle ----
    pub fn circle_create(
        ctx: Context<CircleCreate>,
        id: u64,
        contribution: u64,
        members_n: u8,
        period_secs: i64,
        deposit: u64,
    ) -> Result<()> {
        circle::handle_circle_create(ctx, id, contribution, members_n, period_secs, deposit)
    }
    pub fn circle_join(ctx: Context<CircleJoin>) -> Result<()> {
        circle::handle_circle_join(ctx)
    }
    pub fn circle_leave(ctx: Context<CircleLeave>) -> Result<()> {
        circle::handle_circle_leave(ctx)
    }
    pub fn circle_pay(ctx: Context<CirclePay>, round: u8) -> Result<()> {
        circle::handle_circle_pay(ctx, round)
    }
    pub fn circle_settle<'info>(ctx: Context<'info, CircleSettle<'info>>, round: u8) -> Result<()> {
        circle::handle_circle_settle(ctx, round)
    }

    // ---- mandate ----
    pub fn mandate_create(
        ctx: Context<MandateCreate>,
        id: u64,
        amount: u64,
        period_secs: i64,
        periods: u32,
        start: i64,
    ) -> Result<()> {
        mandate::handle_mandate_create(ctx, id, amount, period_secs, periods, start)
    }
    pub fn mandate_collect(ctx: Context<MandateCollect>) -> Result<()> {
        mandate::handle_mandate_collect(ctx)
    }
    pub fn mandate_cancel(ctx: Context<MandateCancel>) -> Result<()> {
        mandate::handle_mandate_cancel(ctx)
    }

    // ---- packet ----
    #[allow(clippy::too_many_arguments)]
    pub fn packet_create(
        ctx: Context<PacketCreate>,
        id: u64,
        total: u64,
        shares: u8,
        mode: PacketMode,
        amounts: Vec<u64>,
        claim_key: Pubkey,
        expires_at: i64,
    ) -> Result<()> {
        packet::handle_packet_create(ctx, id, total, shares, mode, amounts, claim_key, expires_at)
    }
    pub fn packet_claim(ctx: Context<PacketClaim>) -> Result<()> {
        packet::handle_packet_claim(ctx)
    }
    pub fn packet_reclaim(ctx: Context<PacketReclaim>) -> Result<()> {
        packet::handle_packet_reclaim(ctx)
    }
}
