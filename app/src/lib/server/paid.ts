import "server-only";
import type { Address, Signature } from "@solana/kit";
import { rpc, USDC_MINT } from "../chain/chain";

/**
 * Dollars `from` paid `to` in payment `sig` (min of `to`'s gain and `from`'s loss; `from` must have signed),
 * plus when it landed (unix ms). Zero if it failed, is unknown, or moved nothing between them.
 */
export async function paidValue(sig: string, from: Address, to: Address): Promise<{ value: bigint; at: number }> {
  const none = { value: 0n, at: 0 };
  if (!/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(sig)) return none;
  const tx = await rpc.getTransaction(sig as Signature, { maxSupportedTransactionVersion: 0, encoding: "json", commitment: "confirmed" }).send().catch(() => null);
  if (!tx?.meta || tx.meta.err) return none;
  const { accountKeys, header } = tx.transaction.message;
  if (!accountKeys.slice(0, header.numRequiredSignatures).includes(from)) return none;
  const delta = (owner: Address) => {
    const sum = (list: typeof tx.meta.preTokenBalances) =>
      (list ?? []).filter((b) => b.owner === owner && b.mint === USDC_MINT).reduce((s, b) => s + BigInt(b.uiTokenAmount.amount), 0n);
    return sum(tx.meta!.postTokenBalances) - sum(tx.meta!.preTokenBalances);
  };
  const gained = delta(to);
  const lost = -delta(from);
  const value = gained < lost ? gained : lost;
  return { value: value > 0n ? value : 0n, at: tx.blockTime ? Number(tx.blockTime) * 1000 : 0 };
}

/** Delivered payment from → to of ≥ `min`, landed after `sinceMs` (1 min clock slack). */
export async function paidOnchain(sig: string, from: Address, to: Address, min: bigint, sinceMs: number): Promise<boolean> {
  const { value, at } = await paidValue(sig, from, to);
  return value > 0n && value >= min && at >= sinceMs - 60_000;
}

/** Looks like a payment signature (base58, 64 bytes). */
export const isSig = (v: unknown): v is string => typeof v === "string" && /^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(v);
