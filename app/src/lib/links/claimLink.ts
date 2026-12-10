"use client";
import { createKeyPairSignerFromPrivateKeyBytes, getBase58Decoder, getBase58Encoder, type Address, type KeyPairSigner } from "@solana/kit";
import { rpc, toAddress } from "../chain/chain";
import { fetchMaybeEscrow } from "../solana/generated";
import { claimEscrow, createEscrow } from "../chain/tx";

// Claim links: money held by the program, collectable by whoever holds the one-time key in the URL fragment
// (fragment never reaches a server). The key only collects this one link and holds no money. Sender can take
// it back after 7 days.
const WEEK = 7 * 24 * 3600;

export type LinkInfo = { from: Address; amount: bigint; expiresAt: number; settled: boolean };

/** Fresh throwaway key: `b58` goes in the link, `signer.address` is what the program checks. */
export async function newLinkKey(): Promise<{ b58: string; signer: KeyPairSigner }> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return { b58: getBase58Decoder().decode(bytes), signer: await createKeyPairSignerFromPrivateKeyBytes(bytes) };
}

/** Signer from a link's key (base58, 32 bytes), or null. */
async function linkSigner(b58: string): Promise<KeyPairSigner | null> {
  try {
    const bytes = getBase58Encoder().encode(b58);
    return bytes.length === 32 ? await createKeyPairSignerFromPrivateKeyBytes(new Uint8Array(bytes)) : null;
  } catch {
    return null;
  }
}

/** Lock `value` and return a shareable link. Resolves once the money is held. */
export async function createLink(me: Address, value: bigint): Promise<{ url: string; sig: string; id: Address }> {
  const key = await newLinkKey();
  const { sig, id } = await createEscrow({ amount: value, claimKey: key.signer.address, expiresAt: Math.floor(Date.now() / 1000) + WEEK });
  rememberLink(me, id);
  return { url: `${location.origin}/claim#${id}.${key.b58}`, sig, id };
}

/** "#<id>.<key>" → { id, key } or null. */
export function parseLink(fragment: string): { id: Address; key: string } | null {
  const [id, key] = fragment.trim().replace(/^#/, "").split(".");
  const a = toAddress(id);
  return a && key ? { id: a, key } : null;
}

/** Collected or taken back = its record is gone (`settled`). */
export async function readLink(id: Address): Promise<LinkInfo> {
  const e = await fetchMaybeEscrow(rpc, id);
  return e.exists
    ? { from: e.data.sender, amount: e.data.amount, expiresAt: Number(e.data.expiresAt), settled: false }
    : { from: id, amount: 0n, expiresAt: 0, settled: true };
}

/** Collect into the connected account. */
export async function collectLink(id: Address, key: string): Promise<string> {
  const signer = await linkSigner(key);
  if (!signer) throw new Error("bad link");
  return claimEscrow(id, signer);
}

// Only link ids are remembered (never the key) so the sender can take back uncollected money.
const store = (me: Address) => `kin.links.${me}`;

function rememberLink(me: Address, id: Address) {
  localStorage.setItem(store(me), JSON.stringify([id, ...myLinkIds(me)]));
}

function myLinkIds(me: Address): Address[] {
  try {
    return (JSON.parse(localStorage.getItem(store(me)) ?? "[]") as unknown[]).flatMap((x) => toAddress(x) ?? []);
  } catch {
    return [];
  }
}
