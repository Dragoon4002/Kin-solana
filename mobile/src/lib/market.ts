import { createSolanaRpc, getBase64EncodedWireTransaction, getBase64Encoder, getSignatureFromTransaction, getTransactionDecoder } from '@solana/kit'
import { signOnMainnet } from './chain/account'
import { API_URL } from './chain/chain'
import { formatMoney } from './chain/money'

// Market data for the Practice (paper) and Trade (Solana mainnet) pages.
// CoinGecko: through our allowlisted proxy app/src/app/api/cg/data (key stays on the server).
// Jupiter: called directly (keyless public API, nothing secret).

export async function cgData<T>(path: string): Promise<T> {
  const res = await fetch(`${API_URL}/api/cg/data/${path}`)
  if (!res.ok) throw new Error(`market ${res.status}`)
  return res.json() as Promise<T>
}

/** Dollars (float) → local-currency string, via the live FX table. */
export const usd = (n: number) => formatMoney(BigInt(Math.round(n * 1e6)))
/** "+2.41%" / "−0.80%". */
export const pct = (n: number | string | null | undefined) => {
  const v = Number(n ?? 0)
  return `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}%`
}
/** Compact dollars for big stats: "$1.3M". */
export const compact = (n: number | string | null | undefined) =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 }).format(Number(n ?? 0))
/** Token prices go from $0.0000018 to $60k: keep ~4 significant digits. */
export const price = (n: number | string) => {
  const v = Number(n)
  return v >= 1 ? `$${v.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : `$${v.toPrecision(4)}`
}

// ---------- CoinGecko shapes (only fields we read) ----------

export type Coin = {
  id: string; symbol: string; name: string; image: string; current_price: number
  price_change_percentage_24h: number | null; high_24h: number; low_24h: number; market_cap?: number
  sparkline_in_7d?: { price: number[] }
}
/** [ms, price] */
export type Series = { prices: [number, number][] }

/** CoinGecko price history of `coin` in `cur` over `days`: [ms, price][]. */
export const pastPrices = async (coin: string, cur: string, days: string) =>
  (await cgData<Series>(`coins/${coin}/market_chart?vs_currency=${cur.toLowerCase()}&days=${days}`)).prices
/** `put` at the first price → what it's worth at the last. */
export function grown(put: number, prices: [number, number][]) {
  const first = prices[0]?.[1] ?? 0
  return put && first ? (put * (prices.at(-1)?.[1] ?? 0)) / first : 0
}

/** Total value over time = Σ qty × price per coin. Series are aligned from the newest point back (CoinGecko returns the same
 *  spacing for the same `days`), cut to the shortest. ponytail: today's quantities for the whole window (no balance history). */
export function valueSeries(held: { qty: number; prices: [number, number][] }[]): [number, number][] {
  const n = Math.min(...held.map((h) => h.prices.length))
  if (!held.length || n < 1) return []
  return held[0].prices.slice(-n).map(([t], i) => [t, held.reduce((a, h) => a + h.qty * h.prices[h.prices.length - n + i][1], 0)])
}

export type Pool = {
  id: string
  attributes: {
    address: string; name: string; base_token_price_usd: string; fdv_usd: string | null; market_cap_usd: string | null
    reserve_in_usd: string; pool_created_at: string
    price_change_percentage: Record<'m5' | 'h1' | 'h6' | 'h24', string>
    volume_usd: Record<'m5' | 'h1' | 'h6' | 'h24', string>
    transactions: Record<'h1' | 'h24', { buys: number; sells: number }>
  }
  relationships: { base_token: { data: { id: string } }; quote_token: { data: { id: string } } }
}
export type TokenRef = { id: string; type: 'token'; attributes: { address: string; symbol: string; name: string; decimals: number; image_url: string | null } }
export type PoolList = { data: Pool[]; included?: TokenRef[] }
export type PoolOne = { data: Pool; included?: TokenRef[] }
/** [unix s, o, h, l, c, volume] */
export type Ohlcv = { data: { attributes: { ohlcv_list: [number, number, number, number, number, number][] } } }
export type Trade = { id: string; attributes: { kind: 'buy' | 'sell'; volume_in_usd: string; block_timestamp: string; tx_hash: string } }
export type TokenInfo = {
  data: { attributes: {
    symbol: string; coingecko_coin_id: string | null; gt_score: number | null; gt_verified: boolean; mint_authority: string | null; freeze_authority: string | null
    is_honeypot: boolean | 'unknown' | null; developer_holding_percentage: string | null
    holders: { count: number | null; distribution_percentage: { top_10: string } | null } | null
  } }
}
export type Balances = { data: { attributes: { total_value_usd: string; balances: {
  address: string; symbol: string; name: string; decimals: number; balance: string | null; balance_raw: string
  price_usd: string | null; value_usd: string | null; h24_price_change_percentage: string | null
}[] } } }
export type Pnl = { data: { attributes: { total_realized_pnl_usd: string; total_unrealized_pnl_usd: string | null; token_stats: {
  address: string; symbol: string; realized_pnl_usd: string; unrealized_pnl_usd: string | null
}[] } } }

/** "solana_<mint>" → mint. */
export const mintOf = (ref: { id: string }) => ref.id.slice(ref.id.indexOf('_') + 1)
export const tokenFor = (list: { included?: TokenRef[] }, ref: { data: { id: string } }) => list.included?.find((t) => t.id === ref.data.id)

// ---------- Safety (GeckoTerminal token info → traffic light) ----------

export type Safety = { level: 'good' | 'warn' | 'bad'; reasons: string[] }
export function safety(info: TokenInfo['data']['attributes']): Safety {
  const bad: string[] = []
  const warn: string[] = []
  if (info.is_honeypot === true) bad.push('Looks like a trap: people can buy but not sell')
  if (info.mint_authority === 'yes') bad.push('Creator can print more at any time')
  if (info.freeze_authority === 'yes') warn.push('Creator can freeze holders')
  const top10 = Number(info.holders?.distribution_percentage?.top_10 ?? NaN)
  if (top10 > 60) bad.push(`Top 10 holders own ${top10.toFixed(0)}%`)
  else if (top10 > 35) warn.push(`Top 10 holders own ${top10.toFixed(0)}%`)
  const dev = Number(info.developer_holding_percentage ?? 0)
  if (dev > 10) warn.push(`Creator still holds ${dev.toFixed(0)}%`)
  const score = info.gt_score ?? 0
  if (score < 40) bad.push(`Low trust score (${score.toFixed(0)}/100)`)
  else if (score < 60) warn.push(`Trust score ${score.toFixed(0)}/100`)
  if (!info.gt_verified) warn.push('Not verified')
  return { level: bad.length ? 'bad' : warn.length ? 'warn' : 'good', reasons: [...bad, ...warn] }
}

/** GeckoTerminal token info, shared by the pool page and Your money (proxy caches 1 h). Unindexed mint → error. */
export const tokenInfo = (mint: string) => ({
  queryKey: ['trade-info', mint],
  queryFn: () => cgData<TokenInfo>(`onchain/networks/solana/tokens/${mint}/info`),
  staleTime: 3_600_000,
})

// ponytail: fixed thresholds; listed wins outright (CoinGecko vetted it), red flags reuse safety()'s "bad" checks.
export const MIN_HOLDERS = 1000
export type Verdict = { kind: 'listed' | 'caution' | 'unknown'; reason: string }
/** Token info → one plain-words label. No info / no score or holders / not listed but no red flags → unknown. */
export function verdict(info?: TokenInfo['data']['attributes'] | null): Verdict {
  if (info?.coingecko_coin_id) return { kind: 'listed', reason: 'Listed on CoinGecko' }
  const holders = info?.holders?.count ?? null
  if (!info || (info.gt_score == null && holders == null)) return { kind: 'unknown', reason: 'Not on CoinGecko' }
  const s = safety(info)
  if (s.level === 'bad') return { kind: 'caution', reason: s.reasons[0] }
  if (holders != null && holders < MIN_HOLDERS) return { kind: 'caution', reason: `Only ${holders} people hold it` }
  return { kind: 'unknown', reason: 'Not on CoinGecko' }
}

// ---------- Jupiter swap (mainnet) ----------

export const SOL_MINT = 'So11111111111111111111111111111111111111112'
export const USDC_MAIN = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const JUP = 'https://lite-api.jup.ag/swap/v1'
const MAINNET_RPC = process.env.EXPO_PUBLIC_MAINNET_RPC || 'https://api.mainnet-beta.solana.com'
export const mainnet = createSolanaRpc(MAINNET_RPC)

/** Popular Solana mainnet tokens for Swap + Spot. `cg` = CoinGecko coin id (prices, images via /coins/markets). */
export const TOKENS = [
  { symbol: 'SOL', mint: SOL_MINT, decimals: 9, cg: 'solana' },
  { symbol: 'USDC', mint: USDC_MAIN, decimals: 6, cg: 'usd-coin' },
  { symbol: 'USDT', mint: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', decimals: 6, cg: 'tether' },
  { symbol: 'JUP', mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', decimals: 6, cg: 'jupiter-exchange-solana' },
  { symbol: 'BONK', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', decimals: 5, cg: 'bonk' },
  { symbol: 'WIF', mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', decimals: 6, cg: 'dogwifcoin' },
  { symbol: 'JTO', mint: 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL', decimals: 9, cg: 'jito-governance-token' },
  { symbol: 'PYTH', mint: 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3', decimals: 6, cg: 'pyth-network' },
  { symbol: 'RAY', mint: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R', decimals: 6, cg: 'raydium' },
] as const
export type Token = (typeof TOKENS)[number]

/** "1.5" with 9 decimals → 1500000000n. Bad input → 0n. */
export function toBase(amount: string, decimals: number): bigint {
  if (!/^\d*\.?\d*$/.test(amount) || !amount) return 0n
  const [i, f = ''] = amount.split('.')
  return BigInt(i || '0') * 10n ** BigInt(decimals) + BigInt((f + '0'.repeat(decimals)).slice(0, decimals) || '0')
}

export type Quote = { inAmount: string; outAmount: string; otherAmountThreshold: string; priceImpactPct: string; slippageBps: number }

export async function quote(inputMint: string, outputMint: string, amount: bigint, slippageBps = 100): Promise<Quote> {
  const res = await fetch(`${JUP}/quote?inputMint=${inputMint}&outputMint=${outputMint}&amount=${amount}&slippageBps=${slippageBps}`)
  if (!res.ok) throw new Error(res.status === 400 ? 'No route for that amount' : `quote ${res.status}`)
  return res.json()
}

/** Jupiter builds the swap for `owner` (simulated: a failing swap never opens the wallet) → wallet signs on mainnet (MWA) → sent → confirmed. */
export async function swap(q: Quote, owner: string): Promise<string> {
  const res = await fetch(`${JUP}/swap`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ quoteResponse: q, userPublicKey: owner, dynamicComputeUnitLimit: true, prioritizationFeeLamports: 'auto' }),
  })
  if (!res.ok) throw new Error(`swap ${res.status}`)
  const { swapTransaction, simulationError } = (await res.json()) as { swapTransaction: string; simulationError?: unknown }
  if (simulationError) throw new Error('insufficient') // e.g. "may not be used to pay transaction fees" = no SOL on mainnet
  const signed = await signOnMainnet(getTransactionDecoder().decode(getBase64Encoder().encode(swapTransaction)), owner)
  const sig = getSignatureFromTransaction(signed)
  await mainnet.sendTransaction(getBase64EncodedWireTransaction(signed), { encoding: 'base64', skipPreflight: false, maxRetries: 3n }).send()
  // ponytail: poll status like sendIxs; 60s cap.
  for (let i = 0; i < 60; i++) {
    const [st] = (await mainnet.getSignatureStatuses([sig]).send()).value
    if (st?.err) throw new Error('Swap failed on chain')
    if (st?.confirmationStatus === 'confirmed' || st?.confirmationStatus === 'finalized') return sig
    await new Promise((r) => setTimeout(r, 1000))
  }
  throw new Error('timeout')
}

/** Swap failure → what to tell the person. */
export function swapError(e: unknown): string {
  const m = String((e as Error)?.message ?? '')
  if (/reject|declin|cancel/i.test(m)) return 'Cancelled in your wallet.'
  if (m === 'mainnet-auth') return "Your wallet didn't connect on mainnet. In Phantom, turn Testnet Mode off for swaps (turn it back on for the rest of Kin)."
  if (m === 'wrong-account') return 'Your wallet signed with a different account than the one connected to Kin. Switch accounts and try again.'
  if (m === 'not-connected') return 'Connect your wallet first.'
  if (/insufficient|0x1\b/i.test(m)) return "Not enough on mainnet for this swap plus the network fee (Kin's test money is on devnet, not mainnet)."
  return "The swap didn't go through. Nothing was taken."
}
