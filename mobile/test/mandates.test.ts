import { describe, expect, it } from 'vitest'
import { dueCount, isDone, nextDue, unitOf, DAY, type Mandate } from '../src/lib/chain/mandates'

const m = (o: Partial<Mandate> = {}): Mandate => ({
  id: 'x' as Mandate['id'], payer: 'p' as Mandate['payer'], payee: 'q' as Mandate['payee'],
  start: 1000, period: 100, periods: 3, amount: 5_000_000n, paid: 0, ...o,
})

describe('autopay schedule (mandates.ts)', () => {
  it('nothing due before the first period ends', () => expect(dueCount(m(), 1099)).toBe(0))
  it('first payment due at start + period', () => expect(dueCount(m(), 1100)).toBe(1))
  it('caps at periods', () => expect(dueCount(m(), 99_999)).toBe(3))
  it('subtracts what was paid', () => expect(dueCount(m({ paid: 2 }), 1300)).toBe(1))
  it('before start = 0, never negative', () => expect(dueCount(m(), 0)).toBe(0))
  it('nextDue follows paid count', () => {
    expect(nextDue(m())).toBe(1100)
    expect(nextDue(m({ paid: 2 }))).toBe(1300)
  })
  it('done when all paid', () => {
    expect(isDone(m({ paid: 3 }))).toBe(true)
    expect(isDone(m({ paid: 2 }))).toBe(false)
  })
  it('unit labels', () => {
    expect(unitOf(30 * DAY)).toBe('month')
    expect(unitOf(14 * DAY)).toBe('14 days')
  })
})
