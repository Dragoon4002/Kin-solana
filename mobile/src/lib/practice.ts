import { useQuery } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import { cgData, type Coin } from './market'

// Practice trading: paper money on live CoinGecko prices. Kept on this device only; nothing is signed or sent.

export const START = 10_000 // dollars
export const COINS = ['solana', 'jupiter-exchange-solana', 'bonk', 'dogwifcoin', 'jito-governance-token', 'pyth-network', 'raydium', 'render-token']

export type Position = { qty: number; cost: number } // cost = dollars paid for what's still held
export type Fill = { coin: string; symbol: string; side: 'buy' | 'sell'; qty: number; price: number; at: number }
export type Book = { cash: number; pos: Record<string, Position>; fills: Fill[] }

const KEY = 'kin.practice'
const fresh = (): Book => ({ cash: START, pos: {}, fills: [] })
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

export const reset = () => set(fresh())

/** Live prices + 7-day sparklines (one call, cached 60s on the server). Practice coins by default; Swap/Spot pass theirs. */
export const useMarkets = (ids: readonly string[] = COINS) =>
  useQuery({
    queryKey: ['markets', ids.join(',')],
    queryFn: () => cgData<Coin[]>(`coins/markets?vs_currency=usd&ids=${ids.join(',')}&sparkline=true&price_change_percentage=24h`),
    refetchInterval: 60_000,
    staleTime: 30_000,
  })
