import { describe, expect, it, vi } from 'vitest'

vi.mock('../src/lib/chain/account', () => ({})) // native wallet bridge; verdict never touches it
const { verdict, MIN_HOLDERS } = await import('../src/lib/market')

type Info = NonNullable<Parameters<typeof verdict>[0]>
// Shape of a real /onchain/networks/solana/tokens/{mint}/info response (JUP), trimmed to what we read.
const jup: Info = {
  symbol: 'JUP', coingecko_coin_id: 'jupiter-exchange-solana', gt_score: 89.6, gt_verified: true,
  mint_authority: 'no', freeze_authority: 'no', is_honeypot: 'unknown', developer_holding_percentage: '0.0',
  holders: { count: 824349, distribution_percentage: { top_10: '64.7' } },
}
const unlisted = (o: Partial<Info>): Info => ({ ...jup, coingecko_coin_id: null, holders: { count: 50_000, distribution_percentage: { top_10: '20' } }, ...o })

describe('verdict', () => {
  it('listed when CoinGecko knows the coin, even with red flags', () => {
    expect(verdict(jup).kind).toBe('listed')
    expect(verdict({ ...jup, mint_authority: 'yes' }).kind).toBe('listed')
  })
  it('unknown with no data', () => {
    expect(verdict(undefined).kind).toBe('unknown')
    expect(verdict(null).kind).toBe('unknown')
    expect(verdict(unlisted({ gt_score: null, holders: null })).kind).toBe('unknown')
  })
  it('caution on low trust score', () => {
    expect(verdict(unlisted({ gt_score: 12 }))).toEqual({ kind: 'caution', reason: 'Low trust score (12/100)' })
  })
  it('caution on other red flags (trap, printable)', () => {
    expect(verdict(unlisted({ is_honeypot: true })).reason).toMatch(/trap/)
    expect(verdict(unlisted({ mint_authority: 'yes' })).reason).toMatch(/print more/)
  })
  it('caution on few holders', () => {
    expect(verdict(unlisted({ holders: { count: MIN_HOLDERS - 1, distribution_percentage: null } }))).toEqual({ kind: 'caution', reason: `Only ${MIN_HOLDERS - 1} people hold it` })
    expect(verdict(unlisted({ holders: { count: MIN_HOLDERS, distribution_percentage: null } })).kind).toBe('unknown')
  })
  it('unlisted but clean is still unknown (not on CoinGecko)', () => {
    expect(verdict(unlisted({}))).toEqual({ kind: 'unknown', reason: 'Not on CoinGecko' })
  })
})
