import { describe, expect, it, vi } from 'vitest'
import type { Coin } from '../src/lib/market'

// market.ts imports the wallet bridge (react-native); the quiz never touches it.
vi.mock('../src/lib/chain/account', () => ({}))
const m = new Map<string, string>()
globalThis.localStorage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } as Storage
const { claimQuiz, quiz, QUIZ_PRIZE, START } = await import('../src/lib/practice')

const coin = (symbol: string, p: number, chg: number, cap: number, spark: number[]): Coin =>
  ({ id: symbol, symbol, name: symbol, image: '', current_price: p, price_change_percentage_24h: chg, high_24h: p, low_24h: p, market_cap: cap, sparkline_in_7d: { price: spark } })
const COINS = [coin('sol', 150, 3, 70e9, [140, 150]), coin('bonk', 0.00002, -5, 1e9, [3, 2]), coin('jup', 0.8, 10, 2e9, [1, 0.8])]
const bySym = (s: string) => COINS.find((c) => c.symbol.toUpperCase() === s)!

describe('quiz from coins/markets', () => {
  it('needs two coins', () => expect(quiz(COINS.slice(0, 1))).toEqual([]))

  for (let seed = 1; seed <= 20; seed++)
    it(`answers match the data (seed ${seed})`, () => {
      let s = seed
      const rand = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
      const qs = quiz(COINS, (d) => `$${d}`, rand)
      expect(qs).toHaveLength(5)
      const [up, cap, cost, line, week] = qs
      const [a, b] = up.options.map(bySym)
      expect(a).not.toBe(b)
      expect(up.options[up.answer]).toBe((a.price_change_percentage_24h! >= b.price_change_percentage_24h! ? a : b).symbol.toUpperCase())
      const [c, d] = cap.options.map(bySym)
      expect(cap.options[cap.answer]).toBe((c.market_cap! >= d.market_cap! ? c : d).symbol.toUpperCase())
      const [e, f] = cost.options.map(bySym)
      expect(cost.options[cost.answer]).toBe((e.current_price >= f.current_price ? e : f).symbol.toUpperCase())
      const ls = bySym(line.q.split(' ')[1])
      const mark = Number(line.q.match(/\$([\d.e-]+)/)![1])
      expect(Math.abs(mark / ls.current_price - 1)).toBeGreaterThanOrEqual(0.05 - 1e-9)
      expect(line.options[line.answer]).toBe(ls.current_price >= mark ? 'Above' : 'Below')
      const ws = bySym(week.q.split(' ')[1])
      expect(week.options[week.answer]).toBe(ws.symbol === 'sol' ? 'Up' : 'Down')
    })
})

describe('quiz prize', () => {
  it('pays once per day', () => {
    expect(claimQuiz(3)).toBe(3 * QUIZ_PRIZE)
    expect(claimQuiz(5)).toBe(0)
    expect(JSON.parse(m.get('kin.practice')!).cash).toBe(START + 3 * QUIZ_PRIZE)
    vi.useFakeTimers({ now: Date.now() + 86_400_000 })
    expect(claimQuiz(1)).toBe(QUIZ_PRIZE)
    vi.useRealTimers()
  })
})
