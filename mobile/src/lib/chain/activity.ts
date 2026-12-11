
import type { Address, Signature } from "@solana/kit";
import { fetchMaybeToken } from "@solana-program/token";
import { rpc, USDC_MINT, usdcAccount } from "./chain";
import { at, describe } from "./counterparty";
import { eventsFromLogs, type KinEvent } from "./programs";

// Activity feed straight from the RPC: signatures touching my dollar account, then each payment's balance
// changes (who gained/lost dollars) and its Kin events (what it was for). Memory only, never browser storage.
// ponytail: newest KEEP payments, PARALLEL fetches at a time; add an indexer when people have long histories.
const KEEP = 40;
const PARALLEL = 5;

export type Item = {
  hash: string; // payment signature (receipt id)
  logIndex: number; // always 0 — one row per payment
  dir: "in" | "out";
  other: Address;
  amount: bigint;
  time: number; // unix ms
  who: string; // "@alice" or a friendly label
  when: string; // "5 min ago"
};
type Raw = Omit<Item, "who" | "when"> & { events: KinEvent[] };

/** Dollar balance (base units); 0 before the first payment in. */
export async function getBalance(me: Address): Promise<bigint> {
  const t = await fetchMaybeToken(rpc, await usdcAccount(me));
  return t.exists ? t.data.amount : 0n;
}

// Hermes (React Native) has no Intl.RelativeTimeFormat: plain English.
const rel = (v: number, unit: string) =>
  v === 0 ? `this ${unit}` : unit === "day" && Math.abs(v) === 1 ? (v < 0 ? "yesterday" : "tomorrow") : v < 0 ? `${-v} ${unit}${v === -1 ? "" : "s"} ago` : `in ${v} ${unit}${v === 1 ? "" : "s"}`;
export function ago(ms: number): string {
  const s = Math.round((ms - Date.now()) / 1000);
  if (s > -45) return "just now";
  for (const [unit, n] of [["minute", 60], ["hour", 3600], ["day", 86400]] as const) {
    const v = Math.round(s / n);
    if (Math.abs(v) < (unit === "minute" ? 60 : unit === "hour" ? 24 : 7)) return rel(v, unit);
  }
  return new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** One payment → my side of it, or null if my dollars didn't move. */
async function one(sig: Signature, me: Address): Promise<Raw | null> {
  const tx = await rpc.getTransaction(sig, { maxSupportedTransactionVersion: 0, encoding: "json", commitment: "confirmed" }).send();
  if (!tx?.meta || tx.meta.err) return null;
  const delta = new Map<string, bigint>(); // owner → dollar change
  const add = (b: { owner?: string; mint: string; uiTokenAmount: { amount: string } }, sign: bigint) => {
    if (b.mint === USDC_MINT && b.owner) delta.set(b.owner, (delta.get(b.owner) ?? 0n) + sign * BigInt(b.uiTokenAmount.amount));
  };
  tx.meta.preTokenBalances?.forEach((b) => add(b, -1n));
  tx.meta.postTokenBalances?.forEach((b) => add(b, 1n));
  const mine = delta.get(me) ?? 0n;
  if (mine === 0n) return null;
  // Counterparty: whoever moved most the other way.
  let other = me;
  let best = 0n;
  for (const [o, d] of delta) if (o !== me && (mine > 0n ? -d : d) > best) [other, best] = [o as Address, mine > 0n ? -d : d];
  return {
    hash: sig, logIndex: 0, dir: mine > 0n ? "in" : "out", other, amount: mine > 0n ? mine : -mine,
    time: tx.blockTime ? Number(tx.blockTime) * 1000 : Date.now(), events: eventsFromLogs(tx.meta.logMessages ?? []),
  };
}

const lastRaw = new Map<string, Raw[]>();
const rawInflight = new Map<string, Promise<Raw[]>>();

/** Newest-first payments to/from `me`, unlabelled. Concurrent calls share one fetch. */
export function payments(me: Address): Promise<Raw[]> {
  if (!rawInflight.has(me)) rawInflight.set(me, fetchPayments(me).finally(() => rawInflight.delete(me)));
  return rawInflight.get(me)!;
}

/** Last payments loaded this session for `me` (no fetch). */
export const cachedPayments = (me: Address): Raw[] | null => lastRaw.get(me) ?? null;

async function fetchPayments(me: Address): Promise<Raw[]> {
  try {
    const sigs = await rpc.getSignaturesForAddress(await usdcAccount(me), { limit: KEEP, commitment: "confirmed" }).send();
    const ok = sigs.filter((s) => !s.err).map((s) => s.signature);
    const out: (Raw | null)[] = [];
    for (let i = 0; i < ok.length; i += PARALLEL) out.push(...(await Promise.all(ok.slice(i, i + PARALLEL).map((s) => one(s, me).catch(() => null)))));
    const raw = out.filter((r): r is Raw => !!r);
    lastRaw.set(me, raw);
    return raw;
  } catch (e) {
    // ponytail: offline or rate-limited — keep showing the last good list.
    if (lastRaw.has(me)) return lastRaw.get(me)!;
    throw e;
  }
}

/** Names/labels for a slice of payments (names cached per address). */
export const label: (raw: Raw[], me?: Address) => Promise<Item[]> = (raw) =>
  Promise.all(raw.map(async ({ events, ...i }) => ({ ...i, who: (await describe(events, i.dir)) ?? (await at(i.other)), when: ago(i.time) })));

/** Newest payments, labelled. */
export const loadActivity = async (me: Address): Promise<Item[]> => label(await payments(me));
