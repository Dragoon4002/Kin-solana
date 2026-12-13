import { address, createSolanaRpc, isAddress, type Address } from "@solana/kit";
import { findAssociatedTokenPda, TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";
import { KIN_PROGRAM_ADDRESS } from "../solana/generated";

// Solana devnet only. Reads only; the wallet-backed signer lives in account.ts (Mobile Wallet Adapter).
export type { Address };
export const CLUSTER = "devnet" as const;
export const RPC_URL = process.env.EXPO_PUBLIC_SOLANA_RPC || "https://api.devnet.solana.com";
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

/** Share links open on WEB_URL; API calls go to the backend on Render (app/ deployed as kin-api). */
export const WEB_URL = process.env.EXPO_PUBLIC_WEB_URL || "https://getkin.space";
export const API_URL = process.env.EXPO_PUBLIC_API_URL || "https://kin-api-vhn4.onrender.com";

export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=${CLUSTER}`;
