import "server-only";
import { address, createSolanaRpc, type Address } from "@solana/kit";
import { cg } from "./coingecko";

// Everything an account holds on Solana MAINNET (SOL + every SPL / Token-2022 balance), priced by CoinGecko onchain
// data. Read-only: Kin's own money features stay on devnet USDC. Consumed by mobile/src/lib/holdings.ts.

const RPC = createSolanaRpc(process.env.SOLANA_MAINNET_RPC || "https://api.mainnet-beta.solana.com");
const TOKEN = address("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const TOKEN_2022 = address("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
const WSOL = "So11111111111111111111111111111111111111112";
const MAX = 30; // ponytail: CoinGecko tokens/multi takes 30 addresses per call; page if wallets hold more priced tokens

export type Holding = {
  mint: string;
  symbol: string;
  name: string;
  image: string | null;
  amount: string; // UI amount (decimal string)
  priceUsd: number | null; // null = CoinGecko has no market price
  valueUsd: number | null;
  change24h: number | null; // %
};
export type Holdings = { items: Holding[]; totalUsd: number; at: number };

type Parsed = { mint: string; tokenAmount: { uiAmountString: string } };
type TokenMeta = { address: string; name: string; symbol: string; image_url: string | null; price_usd: string | null };

async function balances(owner: Address): Promise<Map<string, string>> {
  const [lamports, ...lists] = await Promise.all([
    RPC.getBalance(owner).send(),
    ...[TOKEN, TOKEN_2022].map((programId) => RPC.getTokenAccountsByOwner(owner, { programId }, { encoding: "jsonParsed" }).send()),
  ]);
  const out = new Map<string, string>();
  if (lamports.value > 0n) out.set(WSOL, (Number(lamports.value) / 1e9).toString());
  for (const list of lists)
    for (const { account } of list.value) {
      const info = (account.data as unknown as { parsed: { info: Parsed } }).parsed.info;
      const ui = info.tokenAmount.uiAmountString;
      if (Number(ui) > 0) out.set(info.mint, ui); // ponytail: two accounts of one mint → last wins; merge if it ever matters
    }
  return out;
}

export async function getHoldings(owner: Address): Promise<Holdings> {
  const held = await balances(owner);
  const mints = [...held.keys()].slice(0, MAX);
  if (!mints.length) return { items: [], totalUsd: 0, at: Date.now() };
  const csv = mints.join(",");
  const [meta, change] = await Promise.all([
    cg<{ data: { attributes: TokenMeta }[] }>(`/onchain/networks/solana/tokens/multi/${csv}`, 60),
    cg<{ data: { attributes: { h24_price_change_percentage?: Record<string, string | null> } } }>(
      `/onchain/simple/networks/solana/token_price/${csv}?include_24hr_price_change=true`,
      60,
    ).catch(() => null), // 24h change is a nice-to-have
  ]);
  const byMint = new Map(meta.data.map((t) => [t.attributes.address, t.attributes]));
  const pct = change?.data.attributes.h24_price_change_percentage ?? {};
  const items = mints.map((mint): Holding => {
    const m = byMint.get(mint);
    const amount = held.get(mint)!;
    const priceUsd = m?.price_usd ? Number(m.price_usd) : null;
    const c = pct[mint] ?? pct[mint.toLowerCase()];
    return {
      mint,
      symbol: mint === WSOL ? "SOL" : (m?.symbol ?? "?"),
      name: mint === WSOL ? "Solana" : (m?.name ?? "Unknown"),
      image: m?.image_url && m.image_url !== "missing.png" ? m.image_url : null,
      amount,
      priceUsd,
      valueUsd: priceUsd === null ? null : priceUsd * Number(amount),
      change24h: c == null ? null : Number(c),
    };
  });
  items.sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1));
  return { items, totalUsd: items.reduce((s, i) => s + (i.valueUsd ?? 0), 0), at: Date.now() };
}
