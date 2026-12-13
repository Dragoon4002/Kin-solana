import { useQuery } from '@tanstack/react-query'
import { API_URL } from './chain/chain'
import { FX } from './chain/money'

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
