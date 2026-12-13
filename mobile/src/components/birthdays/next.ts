const DAY_MS = 86_400_000

const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

/** Next birthday at local midnight (today counts). Feb 29 falls on Feb 28 in other years (server reminder uses the same rule). */
export function nextBirthday(month: number, day: number, from = new Date()): Date {
  const today = midnight(from)
  for (let y = today.getFullYear(); ; y++) {
    const leap = new Date(y, 1, 29).getMonth() === 1
    const d = new Date(y, month - 1, month === 2 && day === 29 && !leap ? 28 : day)
    if (d >= today) return d
  }
}

/** Whole days from today to `d` (0 = today). Rounded: DST days are 23/25h. */
export const daysUntil = (d: Date, from = new Date()) => Math.round((d.getTime() - midnight(from).getTime()) / DAY_MS)

/** Soonest first, then by name. */
export function byNext<T extends { month: number; day: number; name: string }>(list: T[], from = new Date()): T[] {
  const at = (b: T) => nextBirthday(b.month, b.day, from).getTime()
  return [...list].sort((a, b) => at(a) - at(b) || a.name.localeCompare(b.name))
}
