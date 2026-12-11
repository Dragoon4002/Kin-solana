import type { Address } from "@solana/kit";
import { rpc } from "./chain";
import { nowSec, scanAny } from "./programs";
import { fetchMandate, getMandateDecoder, MANDATE_DISCRIMINATOR, type Mandate as MandateAccount } from "../solana/generated";

// AutoPay: payer pre-funds N payments; payment k is due at start + k*period. Finished/cancelled ones close and disappear.

export type Mandate = {
  id: Address; payer: Address; payee: Address; start: number; period: number;
  periods: number; amount: bigint; paid: number;
};

const toMandate = (id: Address, m: MandateAccount): Mandate => ({
  id, payer: m.payer, payee: m.payee, start: Number(m.start), period: Number(m.period), periods: m.periods, amount: m.amount, paid: m.paid,
});

/** Throws when it no longer exists. */
export const getMandate = async (id: Address): Promise<Mandate> => toMandate(id, (await fetchMandate(rpc, id)).data);

/** Mandates where I pay (@8) or get paid (@40), newest first. */
export async function listMandates(me: Address): Promise<Mandate[]> {
  return (await scanAny(MANDATE_DISCRIMINATOR, getMandateDecoder(), [8, 40], me)).map(([id, m]) => toMandate(id, m)).sort((a, b) => b.start - a.start);
}

/** Payments due now and unpaid. */
export function dueCount(m: Mandate, t = nowSec()): number {
  return Math.min(Math.floor(Math.max(0, t - m.start) / m.period), m.periods) - m.paid;
}

export const isDone = (m: Mandate) => m.paid >= m.periods;

/** When the next unpaid payment falls due (may be in the past if waiting to be collected). */
export const nextDue = (m: Mandate) => m.start + (m.paid + 1) * m.period;

export const DAY = 86_400;
export const EVERY = [
  { value: 7 * DAY, label: "Weekly", unit: "week", wait: "a week" },
  { value: 30 * DAY, label: "Monthly", unit: "month", wait: "a month" },
  { value: 300, label: "Demo: 5 min", unit: "5 minutes", wait: "5 minutes" },
];
/** "month" in "every month". */
export const unitOf = (period: number) => EVERY.find((e) => e.value === period)?.unit ?? `${Math.round(period / DAY)} days`;
