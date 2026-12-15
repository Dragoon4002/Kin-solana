import { useQuery } from '@tanstack/react-query'
import { API_URL } from './chain/chain'
import { FX, getCurrency } from './chain/money'
import { cgData, type Series } from './market'

// Live dollar → local-currency rates from CoinGecko (USDC price in each fiat), via our proxy
// GET {API_URL}/api/cg/rates → { rates: { INR: 85.1, PHP: 58.2, … }, at: <unix ms> }  (app/src/app/api/cg/rates).
// The API key never ships in the app. Fresh rates are written into FX so formatMoney/fromLocal use them;
// until the first fetch, the last saved rates (or the static table in money.ts) are used.
// Attribution (<CoinGeckoNote/>, components/ui.tsx) only where explicitly asked for: Practice and Trade.

export type Rates = { rates: Record<string, number>; at: number }
const KEY = 'kin.rates'

try {
  const last = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Rates | null
  if (last) Object.assign(FX, last.rates)
} catch {}

export async function fetchRates(): Promise<Rates> {
  const res = await fetch(`${API_URL}/api/cg/rates`)
  if (!res.ok) throw new Error(`rates ${res.status}`)
  const r = (await res.json()) as Rates
  Object.assign(FX, r.rates, { USD: 1 })
  localStorage.setItem(KEY, JSON.stringify(r))
  return r
}

/** Rates, refreshed every minute while a screen uses them. Re-render after load picks up new FX. */
export const useRates = () => useQuery({ queryKey: ['rates'], queryFn: fetchRates, refetchInterval: 60_000, staleTime: 30_000 })

/** USDC price in `currency` over the last `days` (CoinGecko coins/usd-coin/market_chart via the proxy, 300 s cache): [ms, rate][].
 *  Off for USD (always 1). */
export const useRateHistory = (days: number, currency = getCurrency()) =>
  useQuery({
    queryKey: ['rate-history', currency, days],
    queryFn: async () => (await cgData<Series>(`coins/usd-coin/market_chart?vs_currency=${currency.toLowerCase()}&days=${days}`)).prices,
    enabled: currency !== 'USD' && days > 0,
    staleTime: 300_000,
  })

/** Whole days since unix `sec` (min 1): the `days` for useRateHistory. */
export const daysSince = (sec: number, now = Date.now() / 1000) => Math.max(1, Math.ceil((now - sec) / 86_400))

/** From a rate history: rate at the start and now, now vs the period average (%), and what `dollars` gained in local money
 *  by being held in dollars since the start (vs converting to local then). */
export function fxStats(prices: [number, number][], dollars = 0) {
  const first = prices[0]?.[1] ?? 0
  const now = prices.at(-1)?.[1] ?? 0
  const avg = prices.reduce((a, [, v]) => a + v, 0) / (prices.length || 1)
  return { first, now, avg, vsAvg: avg ? (now / avg - 1) * 100 : 0, gain: dollars * (now - first) }
}

/** Local-currency number → "₹1,234.50". */
export const local = (n: number, currency = getCurrency()) =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)
