
import { getAddressEncoder, getProgramDerivedAddress, getU64Encoder, getUtf8Encoder, type Address, type Instruction, type TransactionSigner } from "@solana/kit";
import { fetchMaybeToken, getCreateAssociatedTokenIdempotentInstructionAsync, getTransferCheckedInstruction } from "@solana-program/token";
import { me, sendIxs } from "./account";
import { PROGRAM_ID, rpc, USDC_MINT, usdcAccount, ZERO } from "./chain";
import { DECIMALS } from "./money";
import { nowSec } from "./programs";
import * as ixs from "./ixs";
import {
  fetchCircle, fetchEscrow, fetchMandate, fetchPot, fetchStream, findStreamPda,
  getClaimNameInstructionAsync, getEscrowApproveInstruction, getEscrowClaimInstructionAsync, getEscrowCreateInstructionAsync,
  getEscrowRefundInstructionAsync, getEscrowReleaseInstructionAsync,
  getStreamCancelInstructionAsync, getStreamCreateInstructionAsync, getStreamWithdrawInstructionAsync,
} from "../solana/generated";

// Every write: build instructions → simulate (the plugin estimates compute by simulation, so a failing
// payment throws here, before the wallet is asked) → wallet confirms + pays its own fee → send → confirmed.
// Returns the payment's signature (its receipt id).

const send = (ixs: Instruction[]): Promise<string> => sendIxs(ixs);

const randomId = () => crypto.getRandomValues(new BigUint64Array(1))[0];

/** Create `owner`'s dollar account first if it doesn't exist yet (sender pays the small deposit). */
async function ensureUsdcAccount(owner: Address): Promise<{ ata: Address; ix: Instruction[] }> {
  const ata = await usdcAccount(owner);
  const exists = (await fetchMaybeToken(rpc, ata)).exists;
  return { ata, ix: exists ? [] : [await getCreateAssociatedTokenIdempotentInstructionAsync({ payer: (await me()), owner, mint: USDC_MINT })] };
}

/** Create-if-missing instructions for each distinct owner's dollar account. */
async function ensureAll(owners: readonly Address[]): Promise<Instruction[]> {
  return (await Promise.all([...new Set(owners)].map(async (o) => (await ensureUsdcAccount(o)).ix))).flat();
}

const escrowPda = async (sender: Address, id: bigint) =>
  (await getProgramDerivedAddress({ programAddress: PROGRAM_ID, seeds: [getUtf8Encoder().encode("escrow"), getAddressEncoder().encode(sender), getU64Encoder().encode(id)] }))[0];

/** Plain send of `value` base units to `to`. */
export async function sendDollars(to: Address, value: bigint): Promise<string> {
  const source = await usdcAccount((await me()).address);
  const { ata, ix } = await ensureUsdcAccount(to);
  return send([...ix, getTransferCheckedInstruction({ source, mint: USDC_MINT, destination: ata, authority: (await me()), amount: value, decimals: DECIMALS })]);
}

/** Claim @handle for the connected account (lowercase, 3–20 of a-z 0-9 _). */
export async function claimName(handle: string): Promise<string> {
  return send([await getClaimNameInstructionAsync({ owner: (await me()), handle })]);
}

// ---------- Held money (escrow) ----------

export type EscrowTerms = {
  amount: bigint;
  /** Who gets it (mode A). Leave out for a claim link. */
  to?: Address;
  /** Throwaway key that can collect it (claim link, mode B). Exactly one of `to` / `claimKey`. */
  claimKey?: Address;
  /** Who must OK it (leave out = no one). */
  approver?: Address;
  unlockAt?: number; expiresAt?: number; autoApproveAt?: number; // unix seconds, 0 = none
};

/** Hold money under `terms`. `id` = the held money's account (use it in routes). */
export async function createEscrow(t: EscrowTerms): Promise<{ sig: string; id: Address }> {
  const n = randomId();
  const escrow = await escrowPda((await me()).address, n);
  const ix = await getEscrowCreateInstructionAsync({
    sender: (await me()), mint: USDC_MINT, escrow, senderAta: await usdcAccount((await me()).address),
    id: n, amount: t.amount, to: t.to ?? ZERO, claimKey: t.claimKey ?? ZERO, approver: t.approver ?? ZERO,
    unlockAt: BigInt(t.unlockAt ?? 0), expiresAt: BigInt(t.expiresAt ?? 0), autoApproveAt: BigInt(t.autoApproveAt ?? 0),
  });
  return { sig: await send([ix]), id: escrow };
}

export const approveEscrow = async (id: Address) => send([getEscrowApproveInstruction({ approver: (await me()), escrow: id })]);

/** Pay held money to its recipient (anyone may, once it's payable). */
export async function releaseEscrow(id: Address): Promise<string> {
  const e = (await fetchEscrow(rpc, id)).data;
  const { ata, ix } = await ensureUsdcAccount(e.to);
  return send([...ix, await getEscrowReleaseInstructionAsync({ sender: e.sender, mint: e.mint, escrow: id, recipientAta: ata })]);
}

/** Approver OKs and pays in one transaction (one wallet prompt). Approve runs first, so release sees it. */
export async function approveAndRelease(id: Address): Promise<string> {
  const e = (await fetchEscrow(rpc, id)).data;
  const { ata, ix } = await ensureUsdcAccount(e.to);
  return send([
    getEscrowApproveInstruction({ approver: (await me()), escrow: id }),
    ...ix,
    await getEscrowReleaseInstructionAsync({ sender: e.sender, mint: e.mint, escrow: id, recipientAta: ata }),
  ]);
}

/** Collect a claim link with its throwaway key; money goes to the connected account. */
export async function claimEscrow(id: Address, claimKey: TransactionSigner): Promise<string> {
  const e = (await fetchEscrow(rpc, id)).data;
  const { ata, ix } = await ensureUsdcAccount((await me()).address);
  return send([...ix, await getEscrowClaimInstructionAsync({ claimKey, sender: e.sender, mint: e.mint, escrow: id, destination: ata })]);
}

/** Sender takes it back after it expired. */
export async function refundEscrow(id: Address): Promise<string> {
  const e = (await fetchEscrow(rpc, id)).data;
  return send([await getEscrowRefundInstructionAsync({ sender: (await me()), mint: e.mint, escrow: id, senderAta: await usdcAccount(e.sender) })]);
}

// ---------- Allowance (stream) ----------

/** Pay `total` to `payee` linearly from `start` to `end` (unix seconds; start defaults to now). */
export async function createStream(payee: Address, total: bigint, end: number, start = nowSec()): Promise<{ sig: string; id: Address }> {
  const n = randomId();
  const [stream] = await findStreamPda({ payer: (await me()).address, id: n });
  const ix = await getStreamCreateInstructionAsync({
    payer: (await me()), payee, mint: USDC_MINT, stream, payerAta: await usdcAccount((await me()).address),
    id: n, total, start: BigInt(start), end: BigInt(end),
  });
  return { sig: await send([ix]), id: stream };
}

/** Pay out what has grown so far to the payee (anyone may). */
export async function withdrawStream(id: Address): Promise<string> {
  const s = (await fetchStream(rpc, id)).data;
  const { ata, ix } = await ensureUsdcAccount(s.payee);
  return send([...ix, await getStreamWithdrawInstructionAsync({ payer: s.payer, mint: s.mint, stream: id, payeeAta: ata })]);
}

/** Payer stops it: payee gets what has grown, the rest comes back. */
export async function cancelStream(id: Address): Promise<string> {
  const s = (await fetchStream(rpc, id)).data;
  const { ata, ix } = await ensureUsdcAccount(s.payee);
  return send([...ix, await getStreamCancelInstructionAsync({ payer: (await me()), mint: s.mint, stream: id, payeeAta: ata, payerAta: await usdcAccount(s.payer) })]);
}

// ---------- Family pot ----------

/** New pot paying out at every `target`, split by `bps` (basis points, sum 10000) to `bens` (max 5). */
export async function createPot(target: bigint, bens: Address[], bps: number[]): Promise<{ sig: string; id: Address }> {
  const { pot, ix } = await ixs.potCreateIx(await me(), randomId(), target, bens, bps);
  return { sig: await send([ix]), id: pot };
}

/** Add `amount`. If this reaches the target, it pays out at once (missing payout accounts are made first). */
export async function contributePot(id: Address, amount: bigint): Promise<string> {
  const p = (await fetchPot(rpc, id)).data;
  const vault = await fetchMaybeToken(rpc, await usdcAccount(id));
  const paysOut = (vault.exists ? vault.data.amount : 0n) + amount >= p.target;
  return send([...(paysOut ? await ensureAll(ixs.potBens(p)) : []), await ixs.potContributeIx(await me(), id, p, amount)]);
}

/** Creator or a beneficiary ends the pot; what's in it is split the same way. */
export async function closePot(id: Address): Promise<string> {
  const p = (await fetchPot(rpc, id)).data;
  return send([...(await ensureAll(ixs.potBens(p))), await ixs.potCloseIx(await me(), id, p)]);
}

// ---------- Savings circle ----------

/** New circle of `members` (2–12) paying `contribution` every `periodSecs`. I take seat 1 and put down the deposit
 *  (default = contribution × (members − 1), the minimum). */
export async function createCircle(contribution: bigint, members: number, periodSecs: number, deposit = contribution * BigInt(members - 1)): Promise<{ sig: string; id: Address }> {
  const { circle, ix } = await ixs.circleCreateIx(await me(), randomId(), contribution, members, BigInt(periodSecs), deposit);
  return { sig: await send([ix]), id: circle };
}

/** Take the next seat (puts down the deposit). Circle starts when full. */
export async function joinCircle(id: Address): Promise<string> {
  return send([await ixs.circleJoinIx(await me(), id, (await fetchCircle(rpc, id)).data)]);
}

/** Before it starts: give up my seat, deposit comes back. */
export async function leaveCircle(id: Address): Promise<string> {
  return send([await ixs.circleLeaveIx(await me(), id, (await fetchCircle(rpc, id)).data)]);
}

/** Pay my share for the current round. */
export async function payCircle(id: Address): Promise<string> {
  return send([await ixs.circlePayIx(await me(), id, (await fetchCircle(rpc, id)).data)]);
}

/** Close the current round (anyone, once time is up or all paid): pays this round's member. */
export async function settleCircle(id: Address): Promise<string> {
  const c = (await fetchCircle(rpc, id)).data;
  const owners = c.round === c.n - 1 ? ixs.circleMembers(c) : [c.members[c.round]];
  return send([...(await ensureAll(owners)), await ixs.circleSettleIx(id, c)]);
}

// ---------- AutoPay (mandate) ----------

/** Lock `amount` × `periods` now; payment k goes to `payee` at start + k × periodSecs. */
export async function createMandate(payee: Address, amount: bigint, periodSecs: number, periods: number, start = nowSec()): Promise<{ sig: string; id: Address }> {
  const { mandate, ix } = await ixs.mandateCreateIx(await me(), payee, randomId(), amount, BigInt(periodSecs), periods, BigInt(start));
  return { sig: await send([ix]), id: mandate };
}

/** Pay out every due payment (anyone may). */
export async function collectMandate(id: Address): Promise<string> {
  const m = (await fetchMandate(rpc, id)).data;
  return send([...(await ensureAll([m.payee])), await ixs.mandateCollectIx(id, m)]);
}

/** Payer stops it: due payments go out, the rest comes back. */
export async function cancelMandate(id: Address): Promise<string> {
  const m = (await fetchMandate(rpc, id)).data;
  return send([...(await ensureAll([m.payee])), await ixs.mandateCancelIx(await me(), id, m)]);
}
