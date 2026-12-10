import { address, createSolanaRpc, isAddress, type Address } from "@solana/kit";
import { findAssociatedTokenPda, TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";
import { KIN_PROGRAM_ADDRESS } from "../solana/generated";

// Solana devnet only. Isomorphic (browser + API routes): reads only; the wallet-backed client lives in account.ts.
export type { Address };
export const CLUSTER = "devnet" as const;
export const RPC_URL = process.env.NEXT_PUBLIC_SOLANA_RPC || "https://api.devnet.solana.com";
export const rpc = createSolanaRpc(RPC_URL);

/** Devnet USDC (Circle), 6 decimals — "dollars" everywhere in the UI. */
export const USDC_MINT = address("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU");
export const PROGRAM_ID = KIN_PROGRAM_ADDRESS as Address;
export const ZERO = address("11111111111111111111111111111111"); // Pubkey::default()

/** The account that holds `owner`'s dollars. */
export const usdcAccount = async (owner: Address) =>
  (await findAssociatedTokenPda({ owner, mint: USDC_MINT, tokenProgram: TOKEN_PROGRAM_ADDRESS }))[0];

/** Validated address from untrusted input, or null. */
export const toAddress = (v: unknown): Address | null => (typeof v === "string" && isAddress(v) ? v : null);

export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=${CLUSTER}`;
