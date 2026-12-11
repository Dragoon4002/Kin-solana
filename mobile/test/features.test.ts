import { describe, expect, it, vi } from 'vitest'

// Link helpers import the wallet-side modules (react-native); parsing never touches them.
vi.mock('../src/lib/chain/tx', () => ({}))
vi.mock('../src/lib/chain/account', () => ({}))
import type { Address } from '@solana/kit'
import { ZERO } from '../src/lib/chain/chain'
import { accrued, canRelease, canSettle, circlePhase, CHORE_MARK, expiryAfter, isJar, vestedAt, type Circle, type Escrow, type Stream } from '../src/lib/chain/programs'
import { circleLinkUrl, parseCircleLink } from '../src/lib/links/circleLinks'
import { parsePotLink, potLinkUrl } from '../src/lib/links/potLinks'
import { parseGiftLink } from '../src/lib/links/giftLinks'
import { cleanDue, cleanTitle } from '../src/lib/social/choreMeta'

// Shared logic the six feature screens (circle join, pot, gifts, chores, autopay, money) rely on.
const A = '8BS7dSf31zsGmfFAtoW9JFNPxuYQEL86Paxa5A9iW4wY' as Address
const B = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU' as Address
const C = 'So11111111111111111111111111111111111111112' as Address

describe('circle join links', () => {
  it('round-trips', () => expect(parseCircleLink(circleLinkUrl(A).split('#')[1])).toBe(A))
  it('accepts leading #', () => expect(parseCircleLink(`#${A}`)).toBe(A))
  it('rejects junk', () => {
    expect(parseCircleLink('')).toBeNull()
    expect(parseCircleLink('not-an-address')).toBeNull()
  })
  it('keeps case (base58 ids are case-sensitive)', () => expect(parseCircleLink(A.toLowerCase())).not.toBe(A))
})

describe('pot join links', () => {
  it('round-trips', () => expect(parsePotLink(potLinkUrl(A).split('#')[1])).toBe(A))
  it('rejects junk', () => expect(parsePotLink('#nope')).toBeNull())
})

describe('gift links', () => {
  it('parses id, key and message', () => expect(parseGiftLink(`${A}.k3y&m=Happy%20birthday`)).toEqual({ id: A, key: 'k3y', message: 'Happy birthday' }))
  it('message optional', () => expect(parseGiftLink(`#${A}.k3y`)).toEqual({ id: A, key: 'k3y', message: '' }))
  it('malformed message still a valid gift', () => expect(parseGiftLink(`${A}.k3y&m=%E0%A4%A`)?.message).toBe(''))
  it('caps message at 200 chars', () => expect(parseGiftLink(`${A}.k&m=${'x'.repeat(500)}`)?.message.length).toBe(200))
  it('needs a key', () => expect(parseGiftLink(A)).toBeNull())
  it('rejects bad id', () => expect(parseGiftLink('zzz.key')).toBeNull())
})

const esc = (o: Partial<Escrow> = {}): Escrow => ({
  id: A, from: A, to: B, approver: A, claimKey: ZERO, amount: 1_000_000n, unlockAt: 0, expiresAt: 0,
  autoApproveAt: 0, approved: false, settled: false, kind: 'chore', ...o,
})

describe('held money release rules (chores, gifts)', () => {
  it('chore: not releasable until parent approves', () => expect(canRelease(esc({ unlockAt: CHORE_MARK }), 100)).toBe(false))
  it('chore: releasable once approved', () => expect(canRelease(esc({ unlockAt: CHORE_MARK, approved: true }), 100)).toBe(true))
  it('no approver: releasable once unlocked', () => expect(canRelease(esc({ approver: ZERO, unlockAt: 500 }), 499)).toBe(false))
  it('no approver: unlock time reached', () => expect(canRelease(esc({ approver: ZERO, unlockAt: 500 }), 500)).toBe(true))
  it('expired: never', () => expect(canRelease(esc({ approved: true, expiresAt: 200 }), 200)).toBe(false))
  it('claim link (to = ZERO): never via release', () => expect(canRelease(esc({ to: ZERO, approved: true }), 100)).toBe(false))
  it('auto-approve kicks in', () => expect(canRelease(esc({ autoApproveAt: 300 }), 300)).toBe(true))
  it('expiryAfter = +30 days', () => expect(expiryAfter(0)).toBe(30 * 86_400))
})

const st = (o: Partial<Stream> = {}): Stream => ({ id: A, payer: A, payee: B, start: 100, end: 200, amount: 1_000_000n, withdrawn: 0n, ...o })

describe('allowance streams (money overview totals)', () => {
  it('vests linearly', () => expect(vestedAt(st(), 150)).toBe(500_000))
  it('clamps before/after', () => {
    expect(vestedAt(st(), 0)).toBe(0)
    expect(vestedAt(st(), 999)).toBe(1_000_000)
  })
  it('accrued subtracts withdrawn, exact bigint', () => expect(accrued(st({ withdrawn: 200_000n }), 150)).toBe(300_000n))
  it('accrued before start = 0', () => expect(accrued(st(), 50)).toBe(0n))
})

describe('pots vs jars', () => {
  it('single self beneficiary = jar', () => expect(isJar({ creator: A, beneficiaries: [A] })).toBe(true))
  it('family pot is not a jar', () => {
    expect(isJar({ creator: A, beneficiaries: [B] })).toBe(false)
    expect(isJar({ creator: A, beneficiaries: [A, B] })).toBe(false)
  })
})

const circ = (o: Partial<Circle> = {}): Circle => ({
  id: A, creator: A, contribution: 1_000_000n, deposit: 0n, roundLength: 100, roundStart: 1000, round: 0,
  seats: 3, joined: 3, paidCount: 0, started: true, balance: 0n, members: [], ...o,
})

describe('circles', () => {
  it('phase', () => {
    expect(circlePhase(circ({ started: false }))).toBe('gathering')
    expect(circlePhase(circ())).toBe('running')
  })
  it('settle early when everyone paid', () => expect(canSettle(circ({ paidCount: 3 }), 1001)).toBe(true))
  it('settle when time is up', () => expect(canSettle(circ(), 1100)).toBe(true))
  it('not before time if someone has not paid', () => expect(canSettle(circ({ paidCount: 2 }), 1099)).toBe(false))
  it('never while gathering', () => expect(canSettle(circ({ started: false, paidCount: 3 }), 9999)).toBe(false))
})

describe('chore labels', () => {
  it('trims and caps at 40', () => expect(cleanTitle(`  ${'a'.repeat(60)}  `)).toBe('a'.repeat(40)))
  it('strips control chars, keeps emoji joiners', () => expect(cleanTitle('Walk\u0000 dog 👨‍👩‍👧')).toBe('Walk dog 👨‍👩‍👧'))
  it('empty → null', () => {
    expect(cleanTitle('   ')).toBeNull()
    expect(cleanTitle(42)).toBeNull()
  })
  it('due must be a sane unix time', () => {
    expect(cleanDue(1_800_000_000)).toBe(1_800_000_000)
    expect(cleanDue(-1)).toBe(0)
    expect(cleanDue(1.5)).toBe(0)
    expect(cleanDue('1')).toBe(0)
  })
})

describe('ids', () => it('fixtures are distinct', () => expect(new Set([A, B, C]).size).toBe(3)))
