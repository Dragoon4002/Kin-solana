import { WEB_URL } from "../chain/chain";

import type { Address } from "@solana/kit";
import { collectLink, newLinkKey, parseLink } from "./claimLink";
import { getEscrow, listEscrows, ZERO } from "../chain/programs";
import { createEscrow } from "../chain/tx";

// Gift links: dated claim links. Money is held behind a one-time key in the URL fragment (never sent to a server)
// and can be collected from `unlockAt`. Sender can take it back 60 days after the opening date if never collected.
// Collected/returned gifts' records close and disappear.
const HOLD = 60 * 86_400;

/** `recipient` stays ZERO: whoever opens the link on the date collects it. */
export type GiftLink = { id: Address; from: Address; recipient: Address; amount: bigint; unlockAt: number; expiresAt: number; settled: boolean };

/** Lock `value` until `unlockAt` and return the shareable link. Resolves once the money is held. */
export async function createGiftLink(value: bigint, unlockAt: number, message = ""): Promise<{ url: string; id: Address; sig: string }> {
  const key = await newLinkKey();
  const { sig, id } = await createEscrow({ amount: value, claimKey: key.signer.address, unlockAt, expiresAt: unlockAt + HOLD });
  const m = message.trim() ? `&m=${encodeURIComponent(message.trim())}` : "";
  return { url: `${WEB_URL}/gift/open#${id}.${key.b58}${m}`, id, sig };
}

/** "#<id>.<key>&m=Happy%20birthday" → { id, key, message } or null. */
export function parseGiftLink(fragment: string): { id: Address; key: string; message: string } | null {
  const [head, msg] = fragment.split("&m=");
  const l = parseLink(head);
  if (!l) return null;
  let message = "";
  try {
    message = msg ? decodeURIComponent(msg).slice(0, 200) : "";
  } catch {} // malformed message: still a valid gift
  return { ...l, message };
}

/** Throws once collected or returned (record gone). */
export async function readGiftLink(id: Address): Promise<GiftLink> {
  const e = await getEscrow(id);
  return { id, from: e.from, recipient: ZERO, amount: e.amount, unlockAt: e.unlockAt, expiresAt: e.expiresAt, settled: false };
}

/** On/after the date: collect into the connected account. */
export const openGift = (id: Address, key: string) => collectLink(id, key);

/** Gift links I sent that are still waiting. */
export async function listGiftLinks(me: Address): Promise<GiftLink[]> {
  const { escrows } = await listEscrows(me, "link");
  return escrows
    .filter((e) => e.from === me && e.unlockAt > 0)
    .map((e) => ({ id: e.id, from: e.from, recipient: ZERO, amount: e.amount, unlockAt: e.unlockAt, expiresAt: e.expiresAt, settled: false }))
    .sort((a, b) => b.unlockAt - a.unlockAt);
}

export const isBound = (g: GiftLink) => g.recipient !== ZERO;
