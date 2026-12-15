const DAY = 86_400
export const UNITS = { day: DAY, week: 7 * DAY, month: 30 * DAY, year: 365 * DAY } as const
export type Unit = keyof typeof UNITS
const U64_MAX = 2n ** 64n - 1n

/** Seconds for `n` days/weeks/months/years (month 30d, year 365d), or null if `n` isn't a whole number ≥ 1
 *  or `from + seconds` isn't a safe JS integer (MAX_SAFE_INTEGER < i64 max, so the program's i64 end fits too). */
export function durationSec(n: string, unit: Unit, from = 0): number | null {
  if (!/^\d+$/.test(n) || Number(n) < 1) return null
  const s = Number(n) * UNITS[unit]
  return Number.isSafeInteger(from + s) ? s : null
}

/** `amount` per `interval` seconds, run for `duration` seconds → exact total in base units (floored), null past the program's u64. */
export function streamTotal(amount: bigint, duration: number, interval: number): bigint | null {
  const t = (amount * BigInt(duration)) / BigInt(interval)
  return t > U64_MAX ? null : t
}

/** Local day/month/year → start in unix seconds (today = `now`), or null if not a real date or in the past. */
export function pickDate(d: string, m: string, y: string, now: number): number | null {
  const [D, M, Y] = [d, m, y].map(Number)
  const date = new Date(Y, M - 1, D)
  if (!/^\d{4}$/.test(y) || date.getFullYear() !== Y || date.getMonth() !== M - 1 || date.getDate() !== D) return null
  const t = Math.floor(date.getTime() / 1000)
  return t + DAY <= now ? null : Math.max(t, now)
}
