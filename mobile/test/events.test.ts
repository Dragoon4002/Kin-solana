import { describe, expect, it, vi } from 'vitest'

vi.mock('../src/lib/chain/tx', () => ({}))
vi.mock('../src/lib/chain/account', () => ({}))
import { getBase64Decoder, type Address } from '@solana/kit'
import { PROGRAM_ID } from '../src/lib/chain/chain'
import { eventsFromLogs } from '../src/lib/chain/programs'
import { getPotClosedEventEncoder } from '../src/lib/solana/generated'

// Only "Program data" written while Kin is the running program counts; a lookalike program can't forge events.
const POT = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU' as Address
const FAKE = 'So11111111111111111111111111111111111111112'
const data = `Program data: ${getBase64Decoder().decode(getPotClosedEventEncoder().encode({ pot: POT, amount: 5n }))}`

describe('eventsFromLogs', () => {
  it('reads Kin events', () => {
    const ev = eventsFromLogs([`Program ${PROGRAM_ID} invoke [1]`, data, `Program ${PROGRAM_ID} success`])
    expect(ev).toHaveLength(1)
    expect(ev[0].name).toBe('PotClosed')
  })
  it('ignores the same bytes from another program, top level or CPI', () => {
    expect(eventsFromLogs([`Program ${FAKE} invoke [1]`, data, `Program ${FAKE} success`])).toEqual([])
    expect(
      eventsFromLogs([`Program ${PROGRAM_ID} invoke [1]`, `Program ${FAKE} invoke [2]`, data, `Program ${FAKE} success`, `Program ${PROGRAM_ID} success`]),
    ).toEqual([])
  })
  it('keeps Kin data after a CPI returns', () => {
    const ev = eventsFromLogs([`Program ${PROGRAM_ID} invoke [1]`, `Program ${FAKE} invoke [2]`, `Program ${FAKE} success`, data, `Program ${PROGRAM_ID} success`])
    expect(ev).toHaveLength(1)
  })
})
