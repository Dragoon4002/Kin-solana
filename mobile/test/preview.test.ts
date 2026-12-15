import { describe, expect, it } from 'vitest'
import { USDC_MINT } from '../src/lib/chain/chain'
import { previewOf, type ParsedAcc } from '../src/lib/chain/preview'

const ME = 'HbseebKe6kTNeMEWHxB2rCqR16AV8BCmVnp8Y19zCM6Q'
const VAULT = '8BS7dSf31zsGmfFAtoW9JFNPxuYQEL86Paxa5A9iW4wY'
const NFT = 'So11111111111111111111111111111111111111112'
const sys = (lamports: bigint): ParsedAcc => ({ lamports, data: ['', 'base64'] })
const tok = (owner: string, mint: string, amount: bigint, decimals = 6): ParsedAcc => ({
  lamports: 2_039_280n,
  data: { parsed: { info: { owner, mint, tokenAmount: { amount: String(amount), decimals } } } },
})

describe('preview: what leaves my wallet', () => {
  it('USDC send: shows, counts fee in SOL', () => {
    const p = previewOf(ME, [sys(1_000_000_000n), tok(ME, USDC_MINT, 10_000_000n)], [sys(999_995_000n), tok(ME, USDC_MINT, 4_000_000n)])
    expect(p).toMatchObject({ show: true, usdc: -6_000_000n, sol: -5_000n, tokens: [], warnings: [] })
  })
  it('ignores accounts not mine (escrow vault filling up)', () => {
    const p = previewOf(ME, [sys(1_000_000_000n), tok(VAULT, USDC_MINT, 0n)], [sys(999_995_000n), tok(VAULT, USDC_MINT, 5n)])
    expect(p.show).toBe(false)
    expect(p.usdc).toBe(0n)
  })
  it('receiving only: no sheet', () => {
    const p = previewOf(ME, [sys(1_000_000_000n), null], [sys(997_000_000n), tok(ME, USDC_MINT, 5n)])
    expect(p).toMatchObject({ show: false, usdc: 5n })
  })
  it('warns: empties dollars, NFT out, low SOL', () => {
    const p = previewOf(
      ME,
      [sys(2_000_000n), tok(ME, USDC_MINT, 7n), tok(ME, NFT, 1n, 0)],
      [sys(1_995_000n), tok(ME, USDC_MINT, 0n), tok(ME, NFT, 0n, 0)],
    )
    expect(p.show).toBe(true)
    expect(p.tokens).toEqual([{ mint: NFT, amount: -1n, decimals: 0 }])
    expect(p.warnings).toHaveLength(3)
  })
})
