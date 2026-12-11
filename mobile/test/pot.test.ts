import { beforeEach, describe, expect, it } from 'vitest'
import { forgetPot, rememberPot, seenPots, splitBps } from '../src/components/pot/seen'

describe('pot equal split', () => {
  it('sums to 10000 with every share > 0 for 1..5 people', () => {
    for (let n = 1; n <= 5; n++) {
      const bps = splitBps(n)
      expect(bps).toHaveLength(n)
      expect(bps.reduce((a, b) => a + b, 0)).toBe(10_000)
      expect(bps.every((b) => b > 0)).toBe(true)
    }
  })
  it('gives the remainder to the first person', () => expect(splitBps(3)).toEqual([3334, 3333, 3333]))
})

describe('remembered pots', () => {
  beforeEach(() => {
    const m = new Map<string, string>()
    globalThis.localStorage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } as Storage
  })
  it('remembers once, forgets', () => {
    rememberPot('a')
    rememberPot('a')
    rememberPot('b')
    expect(seenPots()).toEqual(['a', 'b'])
    forgetPot('a')
    expect(seenPots()).toEqual(['b'])
  })
  it('survives junk', () => {
    localStorage.setItem('kin.pots.seen', '{bad')
    expect(seenPots()).toEqual([])
  })
})
