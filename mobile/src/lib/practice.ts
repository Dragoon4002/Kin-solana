import { useQuery } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import { cgData, price, type Coin } from './market'

// Practice trading: paper money on live CoinGecko prices. Kept on this device only; nothing is signed or sent.

export const START = 10_000 // dollars
export const COINS = ['solana', 'jupiter-exchange-solana', 'bonk', 'dogwifcoin', 'jito-governance-token', 'pyth-network', 'raydium', 'render-token']

export type Position = { qty: number; cost: number } // cost = dollars paid for what's still held
export type Fill = { coin: string; symbol: string; side: 'buy' | 'sell'; qty: number; price: number; at: number }
/** Practice perp: `size` = position in dollars, `margin` = size / lev taken from cash, `entry` = mark at open. */
export type PerpPos = { id: string; asset: string; side: 'long' | 'short'; size: number; lev: number; entry: number; margin: number; at: number }
export type Book = { cash: number; pos: Record<string, Position>; fills: Fill[]; perps?: PerpPos[]; quizDay?: string } // perps optional: older saves

const KEY = 'kin.practice'
const fresh = (): Book => ({ cash: START, pos: {}, fills: [], perps: [] })
let book: Book = (() => {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? 'null') as Book | null) ?? fresh()
  } catch {
    return fresh()
  }
})()
const listeners = new Set<() => void>()
function set(next: Book) {
  book = next
  localStorage.setItem(KEY, JSON.stringify(book))
  listeners.forEach((l) => l())
}

export const useBook = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => book,
  )

const fill = (coin: Coin, side: Fill['side'], qty: number): Fill => ({ coin: coin.id, symbol: coin.symbol, side, qty, price: coin.current_price, at: Date.now() })

/** Buy `dollars` worth at the live price. Throws a user-facing message. */
export function buy(coin: Coin, dollars: number) {
  if (!(dollars > 0)) throw new Error('Enter an amount')
  if (dollars > book.cash + 1e-9) throw new Error('Not enough practice cash')
  const qty = dollars / coin.current_price
  const p = book.pos[coin.id] ?? { qty: 0, cost: 0 }
  set({
    cash: book.cash - dollars,
    pos: { ...book.pos, [coin.id]: { qty: p.qty + qty, cost: p.cost + dollars } },
    fills: [fill(coin, 'buy', qty), ...book.fills].slice(0, 100),
  })
}

/** Sell `dollars` worth at the live price. */
export function sell(coin: Coin, dollars: number) {
  const p = book.pos[coin.id]
  if (!(dollars > 0)) throw new Error('Enter an amount')
  if (!p || p.qty <= 0) throw new Error(`You don't hold any ${coin.symbol.toUpperCase()}`)
  const want = dollars / coin.current_price
  if (want > p.qty * 1.001) throw new Error('More than you hold')
  const qty = Math.min(p.qty, want) // 0.1% slack so "Sell all" survives a price tick
  const left = p.qty - qty
  const pos = { ...book.pos }
  if (left <= p.qty * 1e-6) delete pos[coin.id]
  else pos[coin.id] = { qty: left, cost: p.cost * (left / p.qty) }
  set({
    cash: book.cash + qty * coin.current_price,
    pos,
    fills: [fill(coin, 'sell', qty), ...book.fills].slice(0, 100),
  })
}

export const reset = () => set({ ...fresh(), quizDay: book.quizDay }) // keep the quiz day: no second daily prize after a reset

/** Profit/loss in dollars at `mark`. */
export const perpPnl = (p: PerpPos, mark: number) => (p.side === 'long' ? 1 : -1) * p.size * ((mark - p.entry) / p.entry)
/** Mark where the loss eats the whole margin. ponytail: no fees, funding or maintenance margin. */
export const perpLiq = (p: Pick<PerpPos, 'side' | 'entry' | 'lev'>) => (p.side === 'long' ? p.entry * (1 - 1 / p.lev) : p.entry * (1 + 1 / p.lev))

/** Open a practice perp: margin comes out of practice cash. Throws a user-facing message. */
export function openPerp(asset: string, side: PerpPos['side'], size: number, lev: number, mark: number) {
  if (!(size > 0)) throw new Error('Enter a size')
  if (!(mark > 0)) throw new Error('No price yet. Try again in a moment.')
  const margin = size / lev
  if (margin > book.cash + 1e-9) throw new Error('Not enough practice cash for the margin')
  const p: PerpPos = { id: `${Date.now()}`, asset, side, size, lev, entry: mark, margin, at: Date.now() }
  set({ ...book, cash: book.cash - margin, perps: [p, ...(book.perps ?? [])] })
}

/** Close at `mark`: margin + P/L back to cash (never below 0 — a liquidated position returns nothing). */
export function closePerp(id: string, mark: number) {
  const p = book.perps?.find((x) => x.id === id)
  if (!p) return
  set({ ...book, cash: book.cash + Math.max(0, p.margin + perpPnl(p, mark)), perps: (book.perps ?? []).filter((x) => x.id !== id) })
}

/** Live prices + 7-day sparklines (one call, cached 60s on the server). Practice coins by default; Swap/Spot pass theirs. */
export const useMarkets = (ids: readonly string[] = COINS) =>
  useQuery({
    queryKey: ['markets', ids.join(',')],
    queryFn: () => cgData<Coin[]>(`coins/markets?vs_currency=usd&ids=${ids.join(',')}&sparkline=true&price_change_percentage=24h`),
    refetchInterval: 60_000,
    staleTime: 30_000,
  })

// ---------- Daily quiz: questions from live coins/markets data, right answers pay practice cash ----------

export const QUIZ_PRIZE = 100 // practice dollars per right answer
const today = () => new Date().toDateString()
export const quizClaimed = (b: Book) => b.quizDay === today()

/** Once per day (device date): QUIZ_PRIZE × right answers into practice cash. Returns dollars paid (0 if already claimed). */
export function claimQuiz(right: number) {
  if (quizClaimed(book)) return 0
  const won = right * QUIZ_PRIZE
  set({ ...book, cash: book.cash + won, quizDay: today() })
  return won
}

export type Question = { q: string; options: string[]; answer: number }

/** 5 questions from live coin data (needs ≥ 2 coins). `fmt` = dollars → shown price; `rand` injectable for tests. */
export function quiz(coins: Coin[], fmt: (dollars: number) => string = price, rand = Math.random): Question[] {
  if (coins.length < 2) return []
  const sym = (c: Coin) => c.symbol.toUpperCase()
  const any = () => coins[Math.floor(rand() * coins.length)]
  const which = (q: string, val: (c: Coin) => number): Question => {
    const i = Math.floor(rand() * coins.length)
    const j = (i + 1 + Math.floor(rand() * (coins.length - 1))) % coins.length // any other coin
    const [a, b] = [coins[i], coins[j]]
    return { q: `${q}: ${sym(a)} or ${sym(b)}?`, options: [sym(a), sym(b)], answer: val(a) >= val(b) ? 0 : 1 }
  }
  const line = any()
  const mark = line.current_price * (1 + (rand() < 0.5 ? -1 : 1) * (0.05 + 0.15 * rand())) // 5–20% off the price, either side
  const week = any()
  const w = week.sparkline_in_7d?.price ?? []
  const weekUp = w.length > 1 ? w[w.length - 1] >= w[0] : (week.price_change_percentage_24h ?? 0) >= 0 // ponytail: no sparkline → 24h move
  return [
    which('Which went up more in the last 24 hours', (c) => c.price_change_percentage_24h ?? 0),
    which('Which is bigger by total market value', (c) => c.market_cap ?? 0),
    which('Which costs more for one coin', (c) => c.current_price),
    { q: `Is ${sym(line)} above or below ${fmt(mark)} right now?`, options: ['Above', 'Below'], answer: line.current_price >= mark ? 0 : 1 },
    { q: `Did ${sym(week)} go up or down over the last 7 days?`, options: ['Up', 'Down'], answer: weekUp ? 0 : 1 },
  ]
}
