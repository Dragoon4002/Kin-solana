// Solana Actions (Blinks) for share links (/c): pure parts, no reads, so scripts/check-blink.mts runs them offline.
// The route (app/api/actions/c) does the chain reads and hands the results in here.
import {
  appendTransactionMessageInstructions, compileTransaction, createNoopSigner, createTransactionMessage, getBase64EncodedWireTransaction,
  pipe, setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash,
  type Address, type Blockhash, type Instruction,
} from "@solana/kit";
import { getCreateAssociatedTokenIdempotentInstructionAsync, getTransferCheckedInstruction } from "@solana-program/token";
import { USDC_MINT, usdcAccount } from "../chain/chain";
import { DECIMALS } from "../chain/money";
import { potBens, potContributeIx } from "../chain/ixs";
import type { Pot as PotAccount } from "../solana/generated";

/** Devnet genesis hash, CAIP-2 (what X-Blockchain-Ids names). */
export const DEVNET = "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1";

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Action-Version, X-Blockchain-Ids",
  "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
  "X-Action-Version": "2.4",
  "X-Blockchain-Ids": DEVNET,
};

/** "12.5" dollars → base units (6 decimals), or null. Cap $100k: a tap-to-pay link, not a wire. */
export function usdUnits(v: string | null): bigint | null {
  const m = v?.match(/^(\d{1,6})(?:\.(\d{1,2}))?$/);
  if (!m) return null;
  const n = BigInt(m[1]) * 1_000_000n + BigInt((m[2] ?? "").padEnd(6, "0"));
  return n > 0n && n <= 100_000_000_000n ? n : null;
}

async function wire(payer: Address, ixs: Instruction[], blockhash: { blockhash: Blockhash; lastValidBlockHeight: bigint }) {
  const msg = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(createNoopSigner(payer), m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstructions(ixs, m),
  );
  return getBase64EncodedWireTransaction(compileTransaction(msg));
}

type Hash = Parameters<typeof wire>[2];
const ata = (payer: Address, owner: Address) =>
  getCreateAssociatedTokenIdempotentInstructionAsync({ payer: createNoopSigner(payer), owner, mint: USDC_MINT });

/** `account` sends `units` dollars to `to` (their dollar account made first if missing; idempotent). */
export async function payTx(account: Address, to: Address, units: bigint, hash: Hash) {
  const ixs = [
    await ata(account, to),
    getTransferCheckedInstruction({
      source: await usdcAccount(account), mint: USDC_MINT, destination: await usdcAccount(to), authority: createNoopSigner(account), amount: units, decimals: DECIMALS,
    }),
  ];
  return wire(account, ixs, hash);
}

/** `account` chips `units` into a pot; if that fills it, payout accounts are made first (as tx.ts contributePot). */
export async function potTx(account: Address, pot: Address, p: PotAccount, vault: bigint, units: bigint, hash: Hash) {
  const fills = vault + units >= p.target;
  const ixs = [
    ...(fills ? await Promise.all([...new Set(potBens(p))].map((o) => ata(account, o))) : []),
    await potContributeIx(createNoopSigner(account), pot, p, units),
  ];
  return wire(account, ixs, hash);
}
