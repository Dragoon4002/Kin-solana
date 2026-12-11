import { describe, expect, it } from 'vitest'
import type { Address } from '@solana/kit'
import { ZERO } from '../src/lib/chain/chain'
import type { Mandate } from '../src/lib/chain/mandates'
import { circlePart, escrowPart, mandatePart, potPart, streamPart, sum } from '../src/lib/chain/overview'
import type { Circle, Escrow, Pot, Stream } from '../src/lib/chain/programs'

const ME = '8BS7dSf31zsGmfFAtoW9JFNPxuYQEL86Paxa5A9iW4wY' as Address
const YOU = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU' as Address
const P = (yours: bigint, coming = 0n) => ({ yours, coming })

describe('money overview: what is mine', () => {
  // 100 over 100 s, 10 already withdrawn; at t=50 vested 50 → 40 collectable, 50 unvested.
  const s: Stream = { id: ZERO, payer: ME, payee: YOU, start: 0, end: 100, amount: 100n, withdrawn: 10n }
  it('stream payer keeps unvested', () => expect(streamPart(s, ME, 50)).toEqual(P(50n)))
  it('stream payee: collectable yours, rest coming', () => expect(streamPart({ ...s, payer: YOU, payee: ME }, ME, 50)).toEqual(P(40n, 50n)))
  it('stream to self counted once', () => expect(streamPart({ ...s, payee: ME }, ME, 50)).toEqual(P(90n)))
  it('finished stream: payer 0', () => expect(streamPart(s, ME, 999)).toEqual(P(0n)))

  const e = { id: ZERO, from: ME, to: YOU, approver: ZERO, amount: 7n } as Escrow
  it('escrow sent = yours', () => expect(escrowPart(e, ME)).toEqual(P(7n)))
  it('escrow to me = coming', () => expect(escrowPart({ ...e, from: YOU, to: ME }, ME)).toEqual(P(0n, 7n)))
  it('escrow I only approve = not mine', () => expect(escrowPart({ ...e, from: YOU, to: ZERO, approver: ME }, ME)).toEqual(P(0n)))

  const pot = { id: ZERO, creator: ME, target: 100n, round: 0n, balance: 80n, beneficiaries: [ME], shares: [10_000] } as Pot
  it('jar = yours', () => expect(potPart(pot, ME)).toEqual(P(80n)))
  it('pot share = coming', () => expect(potPart({ ...pot, creator: YOU, beneficiaries: [YOU, ME], shares: [7500, 2500] }, ME)).toEqual(P(0n, 20n)))
  it('pot I only made = not mine', () => expect(potPart({ ...pot, beneficiaries: [YOU] }, ME)).toEqual(P(0n)))

  const c = { members: [{ address: YOU, deposit: 5n }, { address: ME, deposit: 3n }] } as Circle
  it('circle = my deposit', () => expect(circlePart(c, ME)).toEqual(P(3n)))

  // 3 payments of 5 every 100 s from t=0; at t=250 two due, none paid.
  const m: Mandate = { id: ZERO, payer: ME, payee: YOU, start: 0, period: 100, periods: 3, amount: 5n, paid: 0 }
  it('autopay payer keeps not-yet-due', () => expect(mandatePart(m, ME, 250)).toEqual(P(5n)))
  it('autopay payee: due = coming', () => expect(mandatePart({ ...m, payer: YOU, payee: ME }, ME, 250)).toEqual(P(0n, 10n)))
  it('autopay after a collect', () => expect(mandatePart({ ...m, paid: 2 }, ME, 250)).toEqual(P(5n)))

  it('sum adds parts', () => expect(sum([P(1n, 2n), P(3n)])).toEqual(P(4n, 2n)))
})
