// Pot helpers with no react-native imports (node-testable).

/** Equal split in basis points (sum 10000); the first person gets the rounding remainder. */
export function splitBps(n: number): number[] {
  const each = Math.floor(10_000 / n)
  return Array.from({ length: n }, (_, i) => (i ? each : 10_000 - each * (n - 1)))
}

// Pots I opened or chipped into but don't create/receive from: listPots can't find those, so remember them here.
// ponytail: device-only list; a new phone needs the link again. Move to the API if that bites.
const KEY = 'kin.pots.seen'

export function seenPots(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

export function rememberPot(id: string) {
  const all = seenPots()
  if (!all.includes(id)) localStorage.setItem(KEY, JSON.stringify([...all, id]))
}

export const forgetPot = (id: string) => localStorage.setItem(KEY, JSON.stringify(seenPots().filter((x) => x !== id)))
