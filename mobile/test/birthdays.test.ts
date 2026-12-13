import { describe, expect, it } from 'vitest'
import { byNext, daysUntil, nextBirthday } from '../src/components/birthdays/next'

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d)

describe('next birthday', () => {
  it('today counts', () => expect(nextBirthday(3, 14, new Date(2027, 2, 14, 18))).toEqual(day(2027, 3, 14)))
  it('wraps to next year once passed', () => expect(nextBirthday(1, 2, day(2026, 12, 13))).toEqual(day(2027, 1, 2)))
  it('Feb 29 is Feb 28 in a common year', () => expect(nextBirthday(2, 29, day(2027, 1, 1))).toEqual(day(2027, 2, 28)))
  it('Feb 29 is Feb 29 in a leap year', () => expect(nextBirthday(2, 29, day(2028, 1, 1))).toEqual(day(2028, 2, 29)))
  it('Feb 29 after Feb 28 of a common year waits a year', () => expect(nextBirthday(2, 29, day(2027, 3, 1))).toEqual(day(2028, 2, 29)))
  it('days until', () => {
    expect(daysUntil(day(2026, 12, 20), new Date(2026, 11, 13, 23))).toBe(7)
    expect(daysUntil(nextBirthday(12, 13, day(2026, 12, 13)), day(2026, 12, 13))).toBe(0)
  })
})

describe('sort by next occurrence', () => {
  it('soonest first across the year end, Feb 29 included', () => {
    const list = [
      { name: 'mum', month: 12, day: 1 }, // passed → Dec 2027
      { name: 'dad', month: 1, day: 5 },
      { name: 'leap', month: 2, day: 29 }, // Feb 28 2027
      { name: 'kid', month: 12, day: 25 },
      { name: 'aunt', month: 12, day: 25 },
    ]
    expect(byNext(list, day(2026, 12, 13)).map((b) => b.name)).toEqual(['aunt', 'kid', 'dad', 'leap', 'mum'])
  })
})
