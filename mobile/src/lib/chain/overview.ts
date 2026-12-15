import type { Address } from "@solana/kit";
import { dueCount, type Mandate } from "./mandates";
import { accrued, isJar, nowSec, same, type Circle, type Escrow, type Pot, type Stream } from "./programs";

// Money overview: how much of each record is mine now (`yours`, would come back to me if cancelled/closed)
// vs on its way to me (`coming`). Rules follow the program's cancel/close payouts (solana/programs/kin/src).

export type Part = { yours: bigint; coming: bigint };
const part = (yours = 0n, coming = 0n): Part => ({ yours, coming });

/** Payer keeps the unvested rest; payee owns what's collectable, the rest is coming. */
export function streamPart(s: Stream, me: Address, t = nowSec()): Part {
  const ready = accrued(s, t);
  const left = s.amount - s.withdrawn - ready;
  const pays = same(s.payer, me), gets = same(s.payee, me);
  if (pays && gets) return part(left + ready);
  if (pays) return part(left);
  if (gets) return part(ready, left);
  return part();
}

/** Sender's until released (refunds on expiry); recipient's is coming. Approver-only = not mine. */
export function escrowPart(e: Escrow, me: Address): Part {
  if (same(e.from, me)) return part(e.amount);
  if (same(e.to, me)) return part(0n, e.amount);
  return part();
}

/** Jar = mine. Other pots: my beneficiary share of what's in it is coming; creator-only = not mine. */
export function potPart(p: Pot, me: Address): Part {
  if (isJar(p)) return same(p.creator, me) ? part(p.balance) : part();
  const bps = p.beneficiaries.reduce((a, b, i) => (same(b, me) ? a + BigInt(p.shares[i]) : a), 0n);
  return part(0n, (p.balance * bps) / 10_000n);
}

/** My deposit(s) come back; the round pool pays whoever's turn it is. */
export function circlePart(c: Circle, me: Address): Part {
  return part(c.members.reduce((a, m) => (same(m.address, me) ? a + m.deposit : a), 0n));
}

/** Locked = amount × unpaid. On cancel the due ones go to the payee, the rest back to the payer. */
export function mandatePart(m: Mandate, me: Address, t = nowSec()): Part {
  const unpaid = BigInt(Math.max(0, m.periods - m.paid));
  const due = BigInt(Math.max(0, dueCount(m, t)));
  const pays = same(m.payer, me), gets = same(m.payee, me);
  if (pays && gets) return part(m.amount * unpaid);
  if (pays) return part(m.amount * (unpaid - due));
  if (gets) return part(0n, m.amount * due);
  return part();
}

export const sum = (parts: Part[]): Part => parts.reduce((a, p) => part(a.yours + p.yours, a.coming + p.coming), part());

export type Lists = { balance?: bigint; pots?: Pot[]; streams?: Stream[]; circles?: Circle[]; escrows?: Escrow[]; mandates?: Mandate[] };
export const PLACES = ["Wallet", "Savings jars", "Family pots", "Allowances", "Circles", "Gifts & held", "AutoPay"] as const;
/** Where my money sits, one Part per PLACES entry (same order). Used by Your money and the voice assistant. */
export function places(l: Lists, me: Address, t = nowSec()): Part[] {
  const of = (parts: Part[] | undefined) => sum(parts ?? []);
  return [
    part(l.balance ?? 0n),
    of(l.pots?.filter(isJar).map((x) => potPart(x, me))),
    of(l.pots?.filter((x) => !isJar(x)).map((x) => potPart(x, me))),
    of(l.streams?.map((x) => streamPart(x, me, t))),
    of(l.circles?.map((x) => circlePart(x, me))),
    of(l.escrows?.map((x) => escrowPart(x, me))),
    of(l.mandates?.map((x) => mandatePart(x, me, t))),
  ];
}
