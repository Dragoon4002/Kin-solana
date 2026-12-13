import { describe, expect, it } from 'vitest'
import { balances, settleUp, shares } from '../src/lib/social/split'

// Trip settle-up: payments clear every balance, never more than n-1 of them.
describe('trip settle up', () => {
  const sum = (m: Map<string, bigint>) => [...m.values()].reduce((a, b) => a + b, 0n)

  it('shares add up to the amount, leftover to the first', () => {
    const s = shares(100n, ['a', 'b', 'c'])
    expect(sum(s)).toBe(100n)
    expect([...s.values()]).toEqual([34n, 33n, 33n])
  })

  it('balances sum to zero and the plan settles everyone in <= n-1 payments', () => {
    let seed = 7
    const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) % 2 ** 31), seed % n)
    for (let round = 0; round < 200; round++) {
      const people = Array.from({ length: 2 + rnd(8) }, (_, i) => `p${i}`)
      const expenses = Array.from({ length: 1 + rnd(10) }, () => ({
        payer: people[rnd(people.length)],
        amount: BigInt(1 + rnd(1_000_000_000)),
        participants: people.filter(() => rnd(2) === 0).concat(people[0]),
      }))
      const bal = balances(people, expenses)
      expect(sum(bal)).toBe(0n)
      const plan = settleUp(bal)
      expect(plan.length).toBeLessThanOrEqual(people.length - 1)
      expect(plan.every((t) => t.amount > 0n && t.from !== t.to)).toBe(true)
      const after = balances(people, expenses, plan)
      expect([...after.values()].every((v) => v === 0n)).toBe(true)
    }
  })

  it('nothing to pay when already square', () => expect(settleUp(balances(['a', 'b'], [{ payer: 'a', amount: 10n, participants: ['a'] }]))).toEqual([]))
})
