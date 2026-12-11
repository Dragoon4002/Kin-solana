import { AccountRole, type Address, type Instruction, type TransactionSigner } from "@solana/kit";
import { usdcAccount, USDC_MINT } from "./chain";
import {
  findCirclePda, findMandatePda, findPotPda,
  getCircleCreateInstructionAsync, getCircleJoinInstructionAsync, getCircleLeaveInstructionAsync, getCirclePayInstructionAsync,
  getCircleSettleInstructionAsync, getMandateCancelInstructionAsync, getMandateCollectInstructionAsync, getMandateCreateInstructionAsync,
  getPotCloseInstructionAsync, getPotContributeInstructionAsync, getPotCreateInstructionAsync,
  type Circle as CircleAccount, type Mandate as MandateAccount, type Pot as PotAccount,
} from "../solana/generated";

// Pure instruction builders for pot / circle / mandate (no wallet, no reads) — tx.ts adds reads, missing
// dollar accounts and sending; scripts/check-actions.mts checks the account wiring without a chain.

/** Append `owners`' dollar accounts (writable, in order) as the program's remaining accounts. */
async function withAtas(ix: Instruction, owners: readonly Address[]): Promise<Instruction> {
  const atas = await Promise.all(owners.map(usdcAccount));
  return { ...ix, accounts: [...(ix.accounts ?? []), ...atas.map((address) => ({ address, role: AccountRole.WRITABLE }))] };
}

export const potBens = (p: PotAccount) => p.bens.slice(0, p.n);
export const circleMembers = (c: CircleAccount) => c.members.slice(0, c.n);

// ---------- pot ----------

export async function potCreateIx(creator: TransactionSigner, id: bigint, target: bigint, bens: Address[], bps: number[]) {
  const [pot] = await findPotPda({ creator: creator.address, id });
  return { pot, ix: await getPotCreateInstructionAsync({ creator, mint: USDC_MINT, pot, id, target, bens, bps }) };
}

/** Beneficiary accounts always ride along: any contribution may complete the target and pay out. */
export async function potContributeIx(contributor: TransactionSigner, pot: Address, p: PotAccount, amount: bigint) {
  const ix = await getPotContributeInstructionAsync({ contributor, mint: p.mint, pot, contributorAta: await usdcAccount(contributor.address), amount });
  return withAtas(ix, potBens(p));
}

export async function potCloseIx(closer: TransactionSigner, pot: Address, p: PotAccount) {
  return withAtas(await getPotCloseInstructionAsync({ closer, creator: p.creator, mint: p.mint, pot }), potBens(p));
}

// ---------- circle ----------

export async function circleCreateIx(
  creator: TransactionSigner, id: bigint, contribution: bigint, membersN: number, periodSecs: bigint, deposit: bigint,
) {
  const [circle] = await findCirclePda({ creator: creator.address, id });
  const ix = await getCircleCreateInstructionAsync({
    creator, mint: USDC_MINT, circle, creatorAta: await usdcAccount(creator.address), id, contribution, membersN, periodSecs, deposit,
  });
  return { circle, ix };
}

export async function circleJoinIx(member: TransactionSigner, circle: Address, c: CircleAccount) {
  return getCircleJoinInstructionAsync({ member, mint: c.mint, circle, memberAta: await usdcAccount(member.address) });
}

export async function circleLeaveIx(member: TransactionSigner, circle: Address, c: CircleAccount) {
  return getCircleLeaveInstructionAsync({ member, creator: c.creator, mint: c.mint, circle, memberAta: await usdcAccount(member.address) });
}

export async function circlePayIx(member: TransactionSigner, circle: Address, c: CircleAccount) {
  return getCirclePayInstructionAsync({ member, mint: c.mint, circle, memberAta: await usdcAccount(member.address), round: c.round });
}

/** Pays members[round]; the final round also carries every member's account (slot order) for deposits + leftovers. */
export async function circleSettleIx(circle: Address, c: CircleAccount) {
  const ix = await getCircleSettleInstructionAsync({
    creator: c.creator, mint: c.mint, circle, payeeAta: await usdcAccount(c.members[c.round]), round: c.round,
  });
  return c.round === c.n - 1 ? withAtas(ix, circleMembers(c)) : ix;
}

// ---------- mandate (AutoPay) ----------

export async function mandateCreateIx(
  payer: TransactionSigner, payee: Address, id: bigint, amount: bigint, periodSecs: bigint, periods: number, start: bigint,
) {
  const [mandate] = await findMandatePda({ payer: payer.address, id });
  const ix = await getMandateCreateInstructionAsync({
    payer, payee, mint: USDC_MINT, mandate, payerAta: await usdcAccount(payer.address), id, amount, periodSecs, periods, start,
  });
  return { mandate, ix };
}

export async function mandateCollectIx(mandate: Address, m: MandateAccount) {
  return getMandateCollectInstructionAsync({ payer: m.payer, mint: m.mint, mandate, payeeAta: await usdcAccount(m.payee) });
}

export async function mandateCancelIx(payer: TransactionSigner, mandate: Address, m: MandateAccount) {
  return getMandateCancelInstructionAsync({
    payer, mint: m.mint, mandate, payeeAta: await usdcAccount(m.payee), payerAta: await usdcAccount(m.payer),
  });
}
