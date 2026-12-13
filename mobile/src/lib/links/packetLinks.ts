import { getCreateAssociatedTokenIdempotentInstructionAsync } from "@solana-program/token";
import type { Address } from "@solana/kit";
import { me, sendIxs } from "../chain/account";
import { rpc, usdcAccount, USDC_MINT, WEB_URL } from "../chain/chain";
import { nowSec, scanAny } from "../chain/programs";
import {
  fetchMaybePacket, fetchMaybePacketReceipt, findPacketPda, findReceiptPda, getPacketClaimInstructionAsync,
  getPacketCreateInstructionAsync, getPacketDecoder, getPacketReceiptDecoder, getPacketReclaimInstructionAsync,
  PACKET_DISCRIMINATOR, PACKET_RECEIPT_DISCRIMINATOR, PacketMode, type Packet as PacketAccount,
} from "../solana/generated";
import { linkSigner, newLinkKey, parseLink } from "./claimLink";

// Festival red packets (program `packet.rs`): `total` split into up to 50 shares, one per wallet, through a link that
// carries a throwaway claim key (fragment only, never sent to a server). Split is fixed at creation; claim order
// picks the next share. Last claim closes it; otherwise the creator takes back what's left after a day.

export const MAX_SHARES = 50;
/** Smallest share: 1 cent. */
export const MIN_SHARE = 10_000n;
/** Unclaimed shares can come back after this. */
export const PACKET_HOLD = 24 * 3600;

export type ThemeKey = "diwali" | "eid" | "lny" | "christmas";
export const THEMES: Record<ThemeKey, { name: string; emoji: string; bg: string; fg: string }> = {
  lny: { name: "Lunar New Year", emoji: "🧧", bg: "#C8102E", fg: "#FFD45C" },
  diwali: { name: "Diwali", emoji: "🪔", bg: "#7A1F5C", fg: "#FFC94A" },
  eid: { name: "Eid", emoji: "🌙", bg: "#0F5C4A", fg: "#F2D27A" },
  christmas: { name: "Christmas", emoji: "🎄", bg: "#1E5631", fg: "#FFFFFF" },
};
const isTheme = (t: unknown): t is ThemeKey => typeof t === "string" && t in THEMES;

const randU32 = (n: number) => crypto.getRandomValues(new Uint32Array(n));

/** Unbiased crypto-random int in [0, n). */
function randBelow(n: number): number {
  const lim = Math.floor(0x1_0000_0000 / n) * n;
  for (;;) {
    const [x] = randU32(1);
    if (x < lim) return x % n;
  }
}

/** Lucky-draw split: `n` shares, each >= `min`, summing exactly to `total`, in shuffled order. Throws if impossible. */
export function randomSplit(total: bigint, n: number, min = MIN_SHARE): bigint[] {
  if (!Number.isInteger(n) || n < 1 || n > MAX_SHARES) throw new Error("bad share count");
  const spare = total - min * BigInt(n);
  if (spare < 0n) throw new Error("too small");
  const w = [...randU32(n)].map((x) => BigInt(x) + 1n);
  const sum = w.reduce((a, b) => a + b, 0n);
  const out = w.map((x) => min + (spare * x) / sum);
  // floor leftovers (< n units) go one each to random shares
  for (let left = total - out.reduce((a, b) => a + b, 0n); left > 0n; left--) out[randBelow(n)]++;
  for (let i = n - 1; i > 0; i--) {
    const j = randBelow(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export type Packet = {
  id: Address; creator: Address; total: bigint; paid: bigint; shares: number; claimed: number;
  random: boolean; expiresAt: number;
};
const toPacket = (id: Address, p: PacketAccount): Packet => ({
  id, creator: p.creator, total: p.total, paid: p.paid, shares: p.shares, claimed: p.claimed,
  random: p.mode === PacketMode.Random, expiresAt: Number(p.expiresAt),
});

export type PacketClaim = { claimer: Address; amount: bigint; index: number };

/** null once fully opened or taken back (record closes). */
export async function readPacket(id: Address): Promise<Packet | null> {
  const p = await fetchMaybePacket(rpc, id);
  return p.exists ? toPacket(id, p.data) : null;
}

/** Who got how much, in claim order. Receipts outlive the packet. */
export async function packetClaims(id: Address): Promise<PacketClaim[]> {
  return (await scanAny(PACKET_RECEIPT_DISCRIMINATOR, getPacketReceiptDecoder(), [8], id))
    .map(([, r]) => ({ claimer: r.claimer, amount: r.amount, index: r.index }))
    .sort((a, b) => a.index - b.index);
}

/** Packets I made that are still open. */
export async function listMyPackets(me: Address): Promise<Packet[]> {
  return (await scanAny(PACKET_DISCRIMINATOR, getPacketDecoder(), [8], me)).map(([id, p]) => toPacket(id, p)).sort((a, b) => b.expiresAt - a.expiresAt);
}

/** Lock `total` and return the share link. `amounts` = lucky-draw split (from randomSplit), omit for equal shares. */
export async function createPacket(total: bigint, shares: number, theme: ThemeKey, amounts?: bigint[]): Promise<{ id: Address; url: string; appUrl: string; sig: string }> {
  const creator = await me();
  const key = await newLinkKey();
  const n = crypto.getRandomValues(new BigUint64Array(1))[0];
  const [packet] = await findPacketPda({ creator: creator.address, id: n });
  const ix = await getPacketCreateInstructionAsync({
    creator, mint: USDC_MINT, packet, creatorAta: await usdcAccount(creator.address),
    id: n, total, shares, mode: amounts ? PacketMode.Random : PacketMode.Equal, amounts: amounts ?? [],
    claimKey: key.signer.address, expiresAt: BigInt(nowSec() + PACKET_HOLD),
  });
  const sig = await sendIxs([ix]);
  const frag = `${packet}.${key.b58}&t=${theme}`;
  return { id: packet, url: `${WEB_URL}/packet/open#${frag}`, appUrl: `kin://packet/open#${frag}`, sig };
}

/** "#<id>.<key>&t=diwali" → { id, key, theme } or null. Unknown theme → Lunar New Year. */
export function parsePacketLink(fragment: string): { id: Address; key: string; theme: ThemeKey } | null {
  const [head, t] = fragment.split("&t=");
  const l = parseLink(head);
  return l ? { ...l, theme: isTheme(t) ? t : "lny" } : null;
}

/** Open my share into the connected account. Returns the amount received. */
export async function claimPacket(id: Address, b58Key: string): Promise<bigint> {
  const claimKey = await linkSigner(b58Key);
  if (!claimKey) throw new Error("bad link");
  const claimer = await me();
  const [receipt] = await findReceiptPda({ packet: id, claimer: claimer.address });
  if ((await fetchMaybePacketReceipt(rpc, receipt)).exists) throw new Error("already opened");
  const p = await fetchMaybePacket(rpc, id);
  if (!p.exists) throw new Error("packet gone");
  await sendIxs([
    await getCreateAssociatedTokenIdempotentInstructionAsync({ payer: claimer, owner: claimer.address, mint: USDC_MINT }),
    await getPacketClaimInstructionAsync({
      claimKey, claimer, creator: p.data.creator, mint: p.data.mint, packet: id, receipt, claimerAta: await usdcAccount(claimer.address),
    }),
  ]);
  const r = await fetchMaybePacketReceipt(rpc, receipt);
  return r.exists ? r.data.amount : 0n;
}

/** Creator takes back unopened shares after expiry. */
export async function reclaimPacket(id: Address): Promise<string> {
  const creator = await me();
  return sendIxs([
    await getCreateAssociatedTokenIdempotentInstructionAsync({ payer: creator, owner: creator.address, mint: USDC_MINT }),
    await getPacketReclaimInstructionAsync({ creator, mint: USDC_MINT, packet: id, creatorAta: await usdcAccount(creator.address) }),
  ]);
}
