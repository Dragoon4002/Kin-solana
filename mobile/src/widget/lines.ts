import { getBalance } from '../lib/chain/activity'
import { toAddress } from '../lib/chain/chain'
import { formatMoney } from '../lib/chain/money'
import { fetchRates } from '../lib/rates'

/** Home-screen widget text: [balance, "1 dollar = ₹X"], or a setup prompt. Never throws (runs headless). */
export async function widgetLines(): Promise<[string, string] | null> {
  let me = null
  try {
    me = toAddress(JSON.parse(localStorage.getItem('kin.account') ?? 'null')?.address) // Profile saved by lib/chain/account.ts
  } catch {}
  if (!me) return null
  await fetchRates().catch(() => {}) // offline: last saved rates (rates.ts)
  const bal = await getBalance(me).catch(() => null)
  return [bal === null ? "Couldn't refresh" : formatMoney(bal), `1 dollar = ${formatMoney(1_000_000n)}`]
}
