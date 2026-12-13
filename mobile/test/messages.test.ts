import { describe, expect, it, vi } from 'vitest'
import type { Address } from '@solana/kit'
import { mergeMessages, type ChatMessage, type Shown } from '../src/lib/social/messages'

vi.mock('../src/lib/chain/account', () => ({}))

const A = '8BS7dSf31zsGmfFAtoW9JFNPxuYQEL86Paxa5A9iW4wY' as Address
const B = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU' as Address
const msg = (id: string, at: number): ChatMessage => ({ id, from: A, to: B, body: id, kind: 'text', ref: '', at })

describe('mergeMessages', () => {
  it('keeps unsent drafts, drops duplicates, server wins, sorts by time', () => {
    const drafts: Shown[] = [{ ...msg('tmp-1', 30), pending: true }, { ...msg('real', 20), pending: true }]
    const out = mergeMessages([msg('real', 20), msg('old', 10)], drafts)
    expect(out.map((m) => m.id)).toEqual(['old', 'real', 'tmp-1'])
    expect(out[1].pending).toBeUndefined()
  })
})
