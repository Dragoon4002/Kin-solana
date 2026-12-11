import { describe, expect, it } from 'vitest'
import { opensAt, timeLeft } from '../src/components/gift/opens'

const at = (y: number, m: number, d: number, h = 0, min = 0) => Math.floor(new Date(y, m - 1, d, h, min).getTime() / 1000)
const NOW = at(2026, 12, 12, 15, 30)

describe('gift open time', () => {
  it('soon = 2 min from now', () => expect(opensAt('soon', NOW)).toBe(NOW + 120))
  it('tomorrow 9:00', () => expect(opensAt('day', NOW)).toBe(at(2026, 12, 13, 9)))
  it('week 9:00', () => expect(opensAt('week', NOW)).toBe(at(2026, 12, 19, 9)))
  it('month rolls the year', () => expect(opensAt('month', NOW)).toBe(at(2027, 1, 12, 9)))
  it('picked date 9:00', () => expect(opensAt('pick', NOW, '2027-03-05')).toBe(at(2027, 3, 5, 9)))
  it('rejects past, today-already-passed, impossible and junk', () => {
    expect(opensAt('pick', NOW, '2026-12-01')).toBe(0)
    expect(opensAt('pick', NOW, '2026-12-12')).toBe(0) // 9:00 today already gone
    expect(opensAt('pick', NOW, '2027-02-31')).toBe(0)
    expect(opensAt('pick', NOW, 'soon')).toBe(0)
  })
})

describe('time left', () => {
  it('days / hours / minutes', () => {
    expect(timeLeft(3 * 86_400 + 5)).toBe('3 days')
    expect(timeLeft(86_400)).toBe('1 day')
    expect(timeLeft(5 * 3600)).toBe('5 h')
    expect(timeLeft(61)).toBe('2 min')
    expect(timeLeft(0)).toBe('1 min')
  })
})
