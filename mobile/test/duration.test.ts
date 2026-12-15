import { describe, expect, it } from 'vitest'
import { durationSec, pickDate, streamTotal } from '../src/lib/duration'

const NOW = 1_800_000_000
const DAY = 86_400

describe('durationSec', () => {
  it.each([
    ['day', DAY],
    ['week', 7 * DAY],
    ['month', 30 * DAY],
    ['year', 365 * DAY],
  ] as const)('1 %s', (u, s) => expect(durationSec('1', u, NOW)).toBe(s))
  it('n × unit', () => expect(durationSec('12', 'month', NOW)).toBe(360 * DAY))
  it.each(['', '0', '1.5', '-1', 'abc'])('rejects %j', (n) => expect(durationSec(n, 'week', NOW)).toBeNull())
  it('rejects an end past safe integers', () => expect(durationSec('9'.repeat(12), 'year', NOW)).toBeNull())
  it('rejects absurdly long input', () => expect(durationSec('9'.repeat(400), 'week', NOW)).toBeNull())
  it('allows very long but safe', () => expect(durationSec('1000000', 'year', NOW)).toBe(1e6 * 365 * DAY))
})

describe('streamTotal', () => {
  it('500 every 2 weeks for 3 months = 500 × 90/14, exact floor', () => expect(streamTotal(500_000_000n, 90 * DAY, 14 * DAY)).toBe(3_214_285_714n))
  it('same unit = amount × n', () => expect(streamTotal(10_000_000n, 6 * 30 * DAY, 30 * DAY)).toBe(60_000_000n))
  it('shorter than one interval = pro rata', () => expect(streamTotal(70_000_000n, DAY, 7 * DAY)).toBe(10_000_000n))
  it('null past u64', () => expect(streamTotal(2n ** 63n, 2 * DAY, DAY)).toBeNull())
})

describe('pickDate', () => {
  const now = Math.floor(new Date(2026, 11, 16, 15).getTime() / 1000)
  it('today = now', () => expect(pickDate('16', '12', '2026', now)).toBe(now))
  it('future = local midnight', () => expect(pickDate('1', '1', '2027', now)).toBe(new Date(2027, 0, 1).getTime() / 1000))
  it.each([
    ['yesterday', '15', '12', '2026'],
    ['last year', '16', '12', '2025'],
    ['31 Feb', '31', '2', '2027'],
    ['month 13', '1', '13', '2027'],
    ['2-digit year', '1', '1', '27'],
    ['empty', '', '', ''],
  ])('rejects %s', (_, d, m, y) => expect(pickDate(d, m, y, now)).toBeNull())
})
