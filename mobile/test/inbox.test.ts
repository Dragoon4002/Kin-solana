import { describe, expect, it, vi } from 'vitest'

vi.mock('../src/lib/social/contacts', () => ({ api: vi.fn() }))
const { toMobile } = await import('../src/lib/social/inbox')

describe('inbox url → mobile route', () => {
  it('keeps screens mobile has', () => {
    expect(toMobile('/chores/abc')).toBe('/chores/abc')
    expect(toMobile('/gift')).toBe('/gift')
    expect(toMobile('/requests')).toBe('/requests')
  })
  it('falls back to Home for web-only or bad urls', () => {
    expect(toMobile('/invite')).toBe('/home')
    expect(toMobile('/invoice/new?i=1')).toBe('/home')
    expect(toMobile('https://evil.example/x')).toBe('/home')
    expect(toMobile('')).toBe('/home')
    expect(toMobile(undefined)).toBe('/home')
  })
})
