import type { Address } from '@solana/kit'
import type { Look } from '../../components/kinko/Kinko'
import { WEB_URL } from '../chain/chain'
import { getCurrency } from '../chain/money'

// Share link for any win (app/src/app/c): previews show the card picture; on X it's also a Blink.
// `pay` = my @name → "Send @me money" button; `pot` → "Chip in" button. Public: only what's passed here.
export type CardLink = {
  kind: 'win' | 'goal' | 'alert' | 'sent' | 'settled'
  /** ≤40 chars on the card. */ title?: string
  /** win only, ≤60. */ sub?: string
  amount?: bigint
  look?: Look
  pay?: string
  pot?: Address
}

export function cardLink({ amount, look, ...p }: CardLink): string {
  const q = new URLSearchParams({ cur: getCurrency() })
  for (const [k, v] of Object.entries(p)) if (v) q.set(k, k === 'title' ? v.slice(0, 40) : v)
  if (amount !== undefined) q.set('amount', amount.toString())
  if (look) q.set('look', JSON.stringify({ skin: look.skin, accessories: look.accessories }))
  return `${WEB_URL}/c?${q}`
}
