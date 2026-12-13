import { describe, expect, it, vi } from 'vitest'

// packetLinks imports the wallet-side modules (react-native); the split and link parsing never touch them.
vi.mock('../src/lib/chain/tx', () => ({}))
vi.mock('../src/lib/chain/account', () => ({}))
import { MAX_SHARES, MIN_SHARE, parsePacketLink, randomSplit } from '../src/lib/links/packetLinks'

const sum = (a: bigint[]) => a.reduce((x, y) => x + y, 0n)

describe('lucky-draw split', () => {
  it('sums exactly, every share >= min, right length (many runs, all sizes)', () => {
    for (let run = 0; run < 200; run++) {
      const n = 1 + (run % MAX_SHARES)
      const total = MIN_SHARE * BigInt(n) + BigInt(Math.floor(Math.random() * 1e9))
      const s = randomSplit(total, n)
      expect(s).toHaveLength(n)
      expect(sum(s)).toBe(total)
      expect(s.every((x) => x >= MIN_SHARE)).toBe(true)
    }
  })
  it('exact minimum total gives everyone the minimum', () => expect(randomSplit(MIN_SHARE * 3n, 3)).toEqual([MIN_SHARE, MIN_SHARE, MIN_SHARE]))
  it('odd base-unit totals keep every unit', () => expect(sum(randomSplit(10_000_001n, 7, 1n))).toBe(10_000_001n))
  it('is not the same split every time', () => {
    const seen = new Set(Array.from({ length: 20 }, () => randomSplit(100_000_000n, 5).join()))
    expect(seen.size).toBeGreaterThan(1)
  })
  it('refuses impossible splits', () => {
    expect(() => randomSplit(MIN_SHARE * 2n - 1n, 2)).toThrow()
    expect(() => randomSplit(100_000_000n, 0)).toThrow()
    expect(() => randomSplit(100_000_000n, MAX_SHARES + 1)).toThrow()
    expect(() => randomSplit(100_000_000n, 2.5)).toThrow()
  })
})

describe('packet link', () => {
  const id = '8BS7dSf31zsGmfFAtoW9JFNPxuYQEL86Paxa5A9iW4wY'
  it('parses id, key, theme', () => expect(parsePacketLink(`${id}.abc&t=diwali`)).toEqual({ id, key: 'abc', theme: 'diwali' }))
  it('unknown/missing theme falls back', () => expect(parsePacketLink(`#${id}.abc&t=nope`)?.theme).toBe('lny'))
  it('rejects incomplete', () => expect(parsePacketLink(`${id}`)).toBeNull())
})
