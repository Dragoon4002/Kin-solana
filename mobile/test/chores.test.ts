import { describe, expect, it } from 'vitest'
import { streakWeeks, weekStart } from '../src/lib/social/choreMeta'

const at = (iso: string) => Date.parse(iso)
const WEEK = 7 * 86_400_000

describe('weekStart (UTC, Monday)', () => {
  it('maps any moment to Monday 00:00 UTC', () => {
    expect(weekStart(at('2026-12-13T23:59:59Z'))).toBe(at('2026-12-07T00:00:00Z')) // Sunday
    expect(weekStart(at('2026-12-14T00:00:00Z'))).toBe(at('2026-12-14T00:00:00Z')) // Monday
    expect(weekStart(at('1970-01-01T12:00:00Z'))).toBe(at('1969-12-29T00:00:00Z')) // epoch Thursday
  })
  it('ignores the local timezone', () => {
    // 23:30 Sunday in UTC is already Monday in Asia; still the old week.
    expect(weekStart(at('2026-12-14T05:00:00+05:30'))).toBe(at('2026-12-07T00:00:00Z'))
  })
})

describe('streakWeeks', () => {
  const now = at('2026-12-16T12:00:00Z') // Wednesday
  const wk = (n: number) => now - n * WEEK // n weeks ago, same weekday

  it('is 0 with no payments', () => expect(streakWeeks([], now)).toBe(0))
  it('counts consecutive weeks up to this week', () => expect(streakWeeks([wk(0), wk(1), wk(2)], now)).toBe(3))
  it('counts many payments in one week once', () => expect(streakWeeks([wk(0), wk(0) - 1000, wk(0) + 1000, wk(1)], now)).toBe(2))
  it('keeps the streak while this week is still empty', () => expect(streakWeeks([wk(1), wk(2)], now)).toBe(2))
  it('breaks on a missed week', () => {
    expect(streakWeeks([wk(0), wk(2), wk(3)], now)).toBe(1)
    expect(streakWeeks([wk(2), wk(3)], now)).toBe(0)
  })
  it('splits weeks at Monday 00:00 UTC', () => {
    const mon = at('2026-12-14T00:00:00Z')
    expect(streakWeeks([mon - 1, mon], mon)).toBe(2) // Sunday 23:59:59.999 + Monday
  })
  it('ignores unpaid (0) entries', () => expect(streakWeeks([0, 0, wk(0)], now)).toBe(1))
})
