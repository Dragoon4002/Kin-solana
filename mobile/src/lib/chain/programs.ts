import { getBase58Decoder, getBase64Encoder, type Address, type Base58EncodedBytes, type Decoder, type ReadonlyUint8Array, type Signature } from "@solana/kit";
import { PROGRAM_ID, rpc, ZERO , usdcAccount } from "./chain";
import { fetchAllMaybeToken } from "@solana-program/token";
import {
  CIRCLE_DISCRIMINATOR, ESCROW_DISCRIMINATOR, fetchCircle, fetchEscrow, fetchPot, fetchStream, getCircleDecoder, getEscrowDecoder,
  getPotDecoder, getStreamDecoder, POT_DISCRIMINATOR, STREAM_DISCRIMINATOR,
  parseCircleCreatedEvent, parseCircleDefaultedEvent, parseCircleEndedEvent, parseCircleJoinedEvent, parseCircleLeftEvent,
  parseCirclePaidEvent, parseCircleSettledEvent, parseCircleStartedEvent,
  parseEscrowApprovedEvent, parseEscrowCreatedEvent, parseEscrowSettledEvent,
  parseMandateCancelledEvent, parseMandateCollectedEvent, parseMandateCreatedEvent, parseNameClaimedEvent,
  parsePotClosedEvent, parsePotContributedEvent, parsePotCreatedEvent, parsePotPaidEvent,
  parseStreamCancelledEvent, parseStreamCreatedEvent, parseStreamWithdrawnEvent,
  type Circle as CircleAccount, type Escrow as EscrowAccount, type Pot as PotAccount, type Stream as StreamAccount,
} from "../solana/generated";

// Readers for programmable money (allowance, held money, pots, circles). Isomorphic (browser + API routes).
// Listing = getProgramAccounts filtered by account type + my address at a fixed byte offset.
// Ids are the record's own account address (base58) — use them in routes as-is.

export { ZERO };
export const nowSec = () => Math.floor(Date.now() / 1000);
export const same = (a?: string, b?: string) => !!a && !!b && a === b;

const b58 = (bytes: ReadonlyUint8Array) => getBase58Decoder().decode(bytes) as Base58EncodedBytes;

/** Program accounts of one type (discriminator), optionally whose address field at `offset` is `who`. */
async function scan<T extends object>(disc: ReadonlyUint8Array, decoder: Decoder<T>, offset?: number, who?: Address): Promise<[Address, T][]> {
  const filters = [{ memcmp: { offset: 0n, bytes: b58(disc), encoding: "base58" as const } }];
  if (offset !== undefined && who) filters.push({ memcmp: { offset: BigInt(offset), bytes: who as unknown as Base58EncodedBytes, encoding: "base58" } });
  const rows = await rpc.getProgramAccounts(PROGRAM_ID, { encoding: "base64", filters }).send();
  return rows.map((r) => [r.pubkey, decoder.decode(getBase64Encoder().encode(r.account.data[0]))]);
}
/** Several scans, de-duplicated by account. */
export async function scanAny<T extends object>(disc: ReadonlyUint8Array, decoder: Decoder<T>, offsets: number[], who: Address) {
  const all = (await Promise.all(offsets.map((o) => scan(disc, decoder, o, who)))).flat();
  return [...new Map(all).entries()];
}

// ---------- Events ----------

const PARSE = {
  CircleCreated: parseCircleCreatedEvent,
  CircleDefaulted: parseCircleDefaultedEvent,
  CircleEnded: parseCircleEndedEvent,
  CircleJoined: parseCircleJoinedEvent,
  CircleLeft: parseCircleLeftEvent,
  CirclePaid: parseCirclePaidEvent,
  CircleSettled: parseCircleSettledEvent,
  CircleStarted: parseCircleStartedEvent,
  MandateCancelled: parseMandateCancelledEvent,
  MandateCollected: parseMandateCollectedEvent,
  MandateCreated: parseMandateCreatedEvent,
  PotClosed: parsePotClosedEvent,
  PotContributed: parsePotContributedEvent,
  PotCreated: parsePotCreatedEvent,
  PotPaid: parsePotPaidEvent,
  EscrowApproved: parseEscrowApprovedEvent,
  EscrowCreated: parseEscrowCreatedEvent,
  EscrowSettled: parseEscrowSettledEvent,
  NameClaimed: parseNameClaimedEvent,
  StreamCancelled: parseStreamCancelledEvent,
  StreamCreated: parseStreamCreatedEvent,
  StreamWithdrawn: parseStreamWithdrawnEvent,
};
type Parsers = typeof PARSE;
export type KinEvent = { [K in keyof Parsers]: { name: K; data: ReturnType<Parsers[K]> } }[keyof Parsers];

/** Kin events emitted in a transaction's logs ("Program data: <base64>"), in order. */
export function eventsFromLogs(logs: readonly string[]): KinEvent[] {
  const out: KinEvent[] = [];
  const stack: string[] = []; // invoke stack: only trust "Program data" written while Kin itself is running
  for (const l of logs) {
    const m = /^Program (\w+) (invoke \[\d+\]|success|failed)/.exec(l);
    if (m) {
      if (m[2].startsWith("invoke")) stack.push(m[1]);
      else stack.pop();
      continue;
    }
    if (!l.startsWith("Program data: ") || stack.at(-1) !== PROGRAM_ID) continue;
    const bytes = getBase64Encoder().encode(l.slice(14));
    for (const [name, parse] of Object.entries(PARSE)) {
      try {
        out.push({ name, data: parse(bytes) } as KinEvent);
        break;
      } catch {} // not this event
    }
  }
  return out;
}

/** Decoded Kin events in payment `sig`. */
export async function txEvents(sig: string): Promise<KinEvent[]> {
  const tx = await rpc.getTransaction(sig as Signature, { maxSupportedTransactionVersion: 0, encoding: "json", commitment: "confirmed" }).send();
  return tx?.meta && !tx.meta.err ? eventsFromLogs(tx.meta.logMessages ?? []) : [];
}

/** Kin events touching account `id` (pot, circle, AutoPay…), newest payment first. */
async function accountEvents(id: Address, limit = 50): Promise<KinEvent[]> {
  // ponytail: one getTransaction per payment; fine for one record's history, add an indexer if lists need it.
  const sigs = await rpc.getSignaturesForAddress(id, { limit, commitment: "confirmed" }).send();
  return (await Promise.all(sigs.filter((s) => !s.err).map((s) => txEvents(s.signature)))).flat();
}

// ---------- Allowance (stream) ----------

export type Stream = { id: Address; payer: Address; payee: Address; start: number; end: number; amount: bigint; withdrawn: bigint };
const toStream = (id: Address, s: StreamAccount): Stream => ({ id, payer: s.payer, payee: s.payee, start: Number(s.start), end: Number(s.end), amount: s.total, withdrawn: s.withdrawn });

export const getStream = async (id: Address): Promise<Stream> => toStream(id, (await fetchStream(rpc, id)).data);

/** Allowances I pay or receive (payer @8, payee @40). Finished ones stay until closed by the program. */
export async function listStreams(me: Address): Promise<Stream[]> {
  return (await scanAny(STREAM_DISCRIMINATOR, getStreamDecoder(), [8, 40], me)).map(([id, s]) => toStream(id, s));
}

/** Earned so far at time `t` (seconds, may be fractional), in base units as a float for smooth display. */
export function vestedAt(s: Stream, t: number): number {
  if (t >= s.end) return Number(s.amount);
  if (t <= s.start) return 0;
  return (Number(s.amount) * (t - s.start)) / (s.end - s.start);
}

/** Collectable right now (exact, matches the program). */
export function accrued(s: Stream, t = nowSec()): bigint {
  const vested = t >= s.end ? s.amount : (s.amount * BigInt(Math.max(0, t - s.start))) / BigInt(s.end - s.start);
  return vested - s.withdrawn;
}

// ---------- Held money (escrow) ----------

export type EscrowKind = "invoice" | "gift" | "bill" | "reserve" | "chore" | "link";
export type Escrow = {
  id: Address; from: Address; to: Address; approver: Address; claimKey: Address; amount: bigint;
  unlockAt: number; expiresAt: number; autoApproveAt: number; approved: boolean;
  /** Always false: settled money's record is closed and disappears. Kept for screens that check it. */
  settled: boolean;
  kind: EscrowKind;
};

// Kind is encoded in the terms: link = claim key, invoice = autoApproveAt, chore = unlockAt CHORE_MARK,
// gift = unlockAt (a real date), reserve = sender OKs it themselves, bill = someone else (or no one) OKs it.
export const CHORE_MARK = 1;
function kindOf(e: Pick<Escrow, "to" | "from" | "approver" | "unlockAt" | "autoApproveAt">): EscrowKind {
  if (e.to === ZERO) return "link";
  if (e.autoApproveAt) return "invoice";
  if (e.unlockAt === CHORE_MARK) return "chore";
  if (e.unlockAt) return "gift";
  return same(e.approver, e.from) ? "reserve" : "bill";
}

/** Approver-gated money must be refundable eventually; 30 days after it could first be paid. */
export const HOLD_DAYS = 30;
export const expiryAfter = (t: number) => t + HOLD_DAYS * 86_400;

const toEscrow = (id: Address, a: EscrowAccount): Escrow => {
  const e = {
    id, from: a.sender, to: a.to, approver: a.approver, claimKey: a.claimKey, amount: a.amount,
    unlockAt: Number(a.unlockAt), expiresAt: Number(a.expiresAt), autoApproveAt: Number(a.autoApproveAt), approved: a.approved, settled: false,
  };
  return { ...e, kind: kindOf(e) };
};

/** Throws when it no longer exists (paid out / returned). */
export const getEscrow = async (id: Address): Promise<Escrow> => toEscrow(id, (await fetchEscrow(rpc, id)).data);

/**
 * Held money where I send (@8), receive (@72) or must OK (@136). `pinged` is kept for screens that show
 * "asked to release" — the program has no ask yet, so it's always empty.
 */
export async function listEscrows(me: Address, kind?: EscrowKind) {
  const all = (await scanAny(ESCROW_DISCRIMINATOR, getEscrowDecoder(), [8, 72, 136], me)).map(([id, a]) => toEscrow(id, a));
  return { escrows: all.filter((e) => !kind || e.kind === kind), pinged: new Map<Address, number>() };
}

/** True when `release` would succeed now. */
export function canRelease(e: Escrow, t = nowSec()): boolean {
  return (
    !e.settled && e.to !== ZERO && t >= e.unlockAt && (e.expiresAt === 0 || t < e.expiresAt) &&
    (e.approver === ZERO || e.approved || (!!e.autoApproveAt && t >= e.autoApproveAt))
  );
}

// ---------- Family pot ----------
// Anyone adds money; each time it holds `target`, that much is split to the beneficiaries by share and `round` ticks up.

export type Pot = {
  id: Address; creator: Address; target: bigint; round: bigint; balance: bigint;
  beneficiaries: Address[]; /** Basis points per beneficiary, sum 10000. */ shares: number[];
};
const toPot = (id: Address, p: PotAccount, balance: bigint): Pot => ({
  id, creator: p.creator, target: p.target, round: p.round, balance, beneficiaries: p.bens.slice(0, p.n), shares: p.bps.slice(0, p.n),
});

/** What each record's own dollar account holds (0 if none). */
async function balances(ids: Address[]): Promise<bigint[]> {
  const accts = await fetchAllMaybeToken(rpc, await Promise.all(ids.map(usdcAccount)));
  return accts.map((a) => (a.exists ? a.data.amount : 0n));
}

/** Throws when it no longer exists (closed). */
export async function getPot(id: Address): Promise<Pot> {
  const [p, [bal]] = await Promise.all([fetchPot(rpc, id), balances([id])]);
  return toPot(id, p.data, bal);
}

/** Pots I made or get paid from. ponytail: scans every pot and filters here; memcmp per beneficiary slot if it grows. */
export async function listPots(me: Address): Promise<Pot[]> {
  const mine = (await scan(POT_DISCRIMINATOR, getPotDecoder())).filter(([, p]) => p.creator === me || p.bens.slice(0, p.n).includes(me));
  const bals = await balances(mine.map(([id]) => id));
  return mine.map(([id, p], i) => toPot(id, p, bals[i]));
}

/** Who added what, newest first. */
export async function potAdds(id: Address): Promise<{ from: Address; amount: bigint; round: bigint }[]> {
  return (await accountEvents(id)).flatMap((e) => (e.name === "PotContributed" ? [{ from: e.data.contributor, amount: e.data.amount, round: e.data.round }] : []));
}

/** Payouts (whole target, split by share), newest first. */
export async function potPayouts(id: Address): Promise<{ round: bigint; amount: bigint }[]> {
  return (await accountEvents(id)).flatMap((e) => (e.name === "PotPaid" ? [{ round: e.data.round, amount: e.data.amount }] : []));
}

/** Savings jar = a pot I save into for myself (sole beneficiary is the creator). */
export const isJar = (p: Pick<Pot, "beneficiaries" | "creator">) => p.beneficiaries.length === 1 && same(p.beneficiaries[0], p.creator);

// ---------- Savings circle ----------
// Seats fill in join order (= payout order). Starts when full; each round everyone pays, then members[round] gets it.

export type CircleMember = { address: Address; /** paid this round */ paid: boolean; defaulted: boolean; deposit: bigint };
export type Circle = {
  id: Address; creator: Address; contribution: bigint; deposit: bigint; roundLength: number; roundStart: number;
  round: number; seats: number; joined: number; paidCount: number; started: boolean; balance: bigint;
  /** Joined members only, in seat order. */ members: CircleMember[];
};
const toCircle = (id: Address, c: CircleAccount, balance: bigint): Circle => ({
  id, creator: c.creator, contribution: c.contribution, deposit: c.deposit, roundLength: Number(c.period), roundStart: Number(c.roundStart),
  round: c.round, seats: c.n, joined: c.joined, paidCount: c.paidCount, started: c.started, balance,
  members: c.members.slice(0, c.joined).map((address, i) => ({ address, paid: c.paid[i], defaulted: c.defaulted[i], deposit: c.dep[i] })),
});

/** Throws when it no longer exists (finished, or everyone left). */
export async function getCircle(id: Address): Promise<Circle> {
  const [c, [bal]] = await Promise.all([fetchCircle(rpc, id), balances([id])]);
  return toCircle(id, c.data, bal);
}

/** Circles I'm seated in. ponytail: scans every circle and filters here. */
export async function listCircles(me: Address): Promise<Circle[]> {
  const mine = (await scan(CIRCLE_DISCRIMINATOR, getCircleDecoder())).filter(([, c]) => c.members.slice(0, c.joined).includes(me));
  const bals = await balances(mine.map(([id]) => id));
  return mine.map(([id, c], i) => toCircle(id, c, bals[i]));
}

export const circleHistory = (id: Address) => accountEvents(id);

/** Unix sec the circle started: its CircleStarted event, else estimated from the round clock (late payouts push rounds back). */
export function circleStart(c: Circle, history: KinEvent[]): number {
  for (const e of history) if (e.name === "CircleStarted") return Number(e.data.roundStart);
  return c.roundStart - c.round * c.roundLength;
}

/** Finished circles close and disappear, so a readable circle is either gathering or running. */
export type CirclePhase = "gathering" | "running";
export const circlePhase = (c: Circle): CirclePhase => (c.started ? "running" : "gathering");

/** Anyone may close the round once time is up, or early if everyone paid. */
export function canSettle(c: Circle, t = nowSec()): boolean {
  return c.started && (c.paidCount >= c.seats || t >= c.roundStart + c.roundLength);
}
