import { describe, expect, it } from 'vitest'
import { actionPush, parseAction } from '../../app/src/lib/server/alerts'
import { localAmount } from '../src/lib/links/payLink'

// Price-triggered actions: server-side validation (app/src/lib/server/alerts.ts) + the push → screen pre-fill.
const ACCT = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU' // any base58 account (devnet USDC mint)

describe('parseAction', () => {
  it('none', () => expect(parseAction(undefined)).toBeNull())
  it('send to @name, normalised', () =>
    expect(parseAction({ kind: 'send', to: 'mum', amount: 1000, currency: 'INR' })).toEqual({ kind: 'send', to: '@mum', amount: '1000', currency: 'INR' }))
  it('send to an account keeps its case', () => expect(parseAction({ kind: 'send', to: ACCT, amount: '5.5', currency: 'USD' })?.to).toBe(ACCT))
  it('gift needs a name, not an account', () => expect(parseAction({ kind: 'gift', to: ACCT, amount: 5, currency: 'USD' })).toBeUndefined())
  it('buy needs a coin, never USDC', () => {
    expect(parseAction({ kind: 'buy', coin: 'solana', amount: 1000, currency: 'INR' })).toEqual({ kind: 'buy', coin: 'solana', amount: '1000', currency: 'INR' })
    expect(parseAction({ kind: 'buy', coin: 'usd-coin', amount: 1, currency: 'USD' })).toBeUndefined()
    expect(parseAction({ kind: 'buy', amount: 1, currency: 'USD' })).toBeUndefined()
  })
  it.each([
    ['unknown kind', { kind: 'swap', to: '@mum', amount: 1, currency: 'USD' }],
    ['zero', { kind: 'send', to: '@mum', amount: 0, currency: 'USD' }],
    ['negative', { kind: 'send', to: '@mum', amount: -1, currency: 'USD' }],
    ['3 decimals', { kind: 'send', to: '@mum', amount: 1.005, currency: 'USD' }],
    ['too big', { kind: 'send', to: '@mum', amount: 1e10, currency: 'USD' }],
    ['bad currency', { kind: 'send', to: '@mum', amount: 1, currency: 'BTC' }],
    ['bad name', { kind: 'send', to: '@Mum!', amount: 1, currency: 'USD' }],
    ['no recipient', { kind: 'send', amount: 1, currency: 'USD' }],
    ['not an object', 'send'],
  ])('rejects %s', (_, v) => expect(parseAction(v)).toBeUndefined())
})

describe('actionPush', () => {
  it('send → copy + /send pre-filled', () => {
    const p = actionPush({ kind: 'send', to: '@mum', amount: '1000', currency: 'INR' }, 'Solana')
    expect(p.cta).toBe('tap to send @mum ₹1,000.00')
    expect(p.url).toBe('/send?amount=1000&cur=INR&to=%40mum')
  })
  it('buy → /swap', () => {
    const p = actionPush({ kind: 'buy', coin: 'solana', amount: '1000', currency: 'INR' }, 'Solana')
    expect(p.cta).toBe('tap to buy ₹1,000.00 of Solana')
    expect(p.url).toBe('/swap?buy=solana&amount=1000&cur=INR')
  })
  it('gift → /gift', () => expect(actionPush({ kind: 'gift', to: '@ravi', amount: '20', currency: 'USD' }, 'Bitcoin').url).toBe('/gift?amount=20&cur=USD&to=%40ravi'))
})

describe('localAmount (push params → amount field)', () => {
  it('same currency: as typed', () => expect(localAmount('1000', 'INR', 'INR')).toBe('1000'))
  it('no cur (Home keypad): as typed', () => expect(localAmount('12.5', undefined, 'USD')).toBe('12.5'))
  it('other currency: converted through dollars', () => expect(localAmount('96.80', 'INR', 'USD')).toBe('1.00'))
  it('junk → empty', () => {
    expect(localAmount('1e9', 'INR', 'INR')).toBe('')
    expect(localAmount('5', 'XYZ', 'USD')).toBe('')
  })
})
