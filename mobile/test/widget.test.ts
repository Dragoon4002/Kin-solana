import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/lib/chain/activity', () => ({ getBalance: vi.fn(async () => 12_345_678n) }))
vi.mock('../src/lib/rates', () => ({
  fetchRates: vi.fn(async () => {
    throw new Error('offline')
  }),
}))

const m = new Map<string, string>()
globalThis.localStorage = {
  getItem: (k: string) => m.get(k) ?? null,
  setItem: (k: string, v: string) => void m.set(k, v),
} as Storage
const { widgetLines } = await import('../src/widget/lines')

describe('widget lines', () => {
  beforeEach(() => m.clear())
  it('no saved account: setup prompt', async () => {
    expect(await widgetLines()).toBeNull()
    m.set('kin.account', '{bad')
    expect(await widgetLines()).toBeNull()
  })
  it('balance + rate in local currency, offline rates fall back', async () => {
    m.set('kin.account', JSON.stringify({ address: 'HbseebKe6kTNeMEWHxB2rCqR16AV8BCmVnp8Y19zCM6Q' }))
    m.set('kin.currency', 'USD')
    expect(await widgetLines()).toEqual(['$12.34', '1 dollar = $1.00'])
  })
})
