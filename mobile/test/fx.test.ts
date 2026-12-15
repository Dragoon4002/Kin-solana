import { describe, expect, it, vi } from 'vitest'
import { valueSeries } from '../src/lib/market'
import { daysSince, fxStats } from '../src/lib/rates'
import { circleStart } from '../src/lib/chain/programs'

// market.ts imports the wallet bridge (react-native); the math never touches it. vi.mock is hoisted above the imports.
vi.mock('../src/lib/chain/account', () => ({}))
vi.mock('../src/lib/chain/tx', () => ({}))

const h = (...v: number[]): [number, number][] => v.map((x, i) => [i * 1000, x])

describe('CoinGecko rate history math', () => {
  it('gain vs local: dollars × (rate now − rate then)', () => {
    const s = fxStats(h(80, 82, 85), 100)
    expect(s.first).toBe(80)
    expect(s.now).toBe(85)
    expect(s.gain).toBe(500)
  })
  it('rupee strengthening = negative gain', () => expect(fxStats(h(90, 85), 10).gain).toBe(-50))
  it('% vs period average', () => {
    expect(fxStats(h(80, 90, 100)).vsAvg).toBeCloseTo(11.11, 2) // avg 90, now 100
    expect(fxStats(h(100, 100, 70)).vsAvg).toBeCloseTo(-22.22, 2) // avg 90, now 70
  })
  it('empty history is all zeros, never NaN', () => expect(fxStats([], 5)).toEqual({ first: 0, now: 0, avg: 0, vsAvg: 0, gain: 0 }))
  it('daysSince: whole days, at least 1', () => {
    expect(daysSince(0, 3 * 86_400 + 1)).toBe(4)
    expect(daysSince(100, 100)).toBe(1)
  })
})

describe('value over time (valueSeries)', () => {
  it('sums qty × price per point', () => {
    expect(valueSeries([{ qty: 2, prices: h(1, 2) }, { qty: 10, prices: h(3, 4) }])).toEqual([[0, 32], [1000, 44]])
  })
  it('aligns from the newest point, cut to the shortest series', () => {
    expect(valueSeries([{ qty: 1, prices: h(9, 1, 2) }, { qty: 1, prices: [[5, 10], [6, 20]] }])).toEqual([[1000, 11], [2000, 22]])
  })
  it('no holdings = no series', () => expect(valueSeries([])).toEqual([]))
})

describe('circle start (payout in local money)', () => {
  const c = { roundStart: 10_000, round: 2, roundLength: 1_000 } as Parameters<typeof circleStart>[0]
  it('uses the CircleStarted event', () =>
    expect(circleStart(c, [{ name: 'CircleStarted', data: { circle: 'x', roundStart: 7_500n } }] as Parameters<typeof circleStart>[1])).toBe(7_500))
  it('else estimates from the round clock', () => expect(circleStart(c, [])).toBe(8_000))
})
