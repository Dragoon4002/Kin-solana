// Pure date helpers for gifts (no react-native: unit-tested in test/gifts.test.ts).

export type When = 'soon' | 'day' | 'week' | 'month' | 'pick'
export const WHEN: { value: When; label: string }[] = [
  { value: 'soon', label: '2 min' },
  { value: 'day', label: 'Tomorrow' },
  { value: 'week', label: '1 week' },
  { value: 'month', label: '1 month' },
  { value: 'pick', label: 'Pick' },
]

const nine = (d: Date) => Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 9).getTime() / 1000)

/** Unix seconds the gift opens: "soon" = 2 min from `now`, else 09:00 local on that day. 0 = no valid future date.
 *  `picked` = "YYYY-MM-DD" for "pick". */
export function opensAt(when: When, now: number, picked = ''): number {
  const d = new Date(now * 1000)
  if (when === 'soon') return now + 120
  if (when === 'day') d.setDate(d.getDate() + 1)
  if (when === 'week') d.setDate(d.getDate() + 7)
  if (when === 'month') d.setMonth(d.getMonth() + 1)
  if (when !== 'pick') return nine(d)
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(picked.trim())
  if (!m) return 0
  const p = new Date(+m[1], +m[2] - 1, +m[3])
  if (p.getMonth() !== +m[2] - 1 || p.getDate() !== +m[3]) return 0 // 2027-02-31
  const t = nine(p)
  return t > now ? t : 0
}

/** "3 days" / "5 h" / "12 min" / "1 min" left. */
export function timeLeft(s: number): string {
  if (s >= 86_400) return `${Math.floor(s / 86_400)} day${s >= 2 * 86_400 ? 's' : ''}`
  if (s >= 3600) return `${Math.floor(s / 3600)} h`
  return `${Math.max(1, Math.ceil(s / 60))} min`
}

/** Time of day a gift opens ("9:00 AM"). */
export const atTime = (t: number) => new Date(t * 1000).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
