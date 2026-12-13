import { useQuery } from '@tanstack/react-query'
import { router, type Href } from 'expo-router'
import { Alert } from 'react-native'
import { useAccount } from '../../lib/chain/account'
import type { Address } from '../../lib/chain/chain'
import { listEscrows, same, type Escrow } from '../../lib/chain/programs'
import { approveAndRelease, refundEscrow, releaseEscrow } from '../../lib/chain/tx'
import { getPushToken } from '../../lib/push'
import { cleanDue, cleanTitle } from '../../lib/social/choreMeta'
import { api, recordPayment } from '../../lib/social/contacts'
import { useAction, useNow } from './kit'

// Shared by /chores and /chores/[id] (port of web components/programs/chores.tsx).
// Titles, due dates and "I did it!" live on /api/chores; the program only holds the money.

export type ChoreMeta = { t: string; due: number; doneAt: number }
type Saved = Record<string, { title: string | null; due: number | null; doneAt?: number } | undefined>
const choreKey = (id: string) => `kin.chore.${id}`

function localMeta(id: string): { t?: string; due?: number } | null {
  try {
    return JSON.parse(localStorage.getItem(choreKey(id)) ?? 'null')
  } catch {
    return null
  }
}

/** Remember a chore's label on this phone (also from a share link). */
export function keepChoreMeta(id: string, title: unknown, due: unknown) {
  const t = cleanTitle(title)
  if (t) localStorage.setItem(choreKey(id), JSON.stringify({ t, due: cleanDue(due) }))
}

/** Poster saves the label for both phones (server tells the kid). This phone keeps a copy too. */
export async function saveChoreMeta(id: Address, t: string, due: number) {
  keepChoreMeta(id, t, due)
  await api('/api/chores', 'POST', { id, title: t, due }).catch(() => {})
}

/** This phone gets pushes ("@kid did a chore"). Call right after a signed write so it reuses that signature. */
export async function subscribePush() {
  const token = await getPushToken().catch(() => null)
  if (token) await api('/api/push/subscribe', 'POST', { kind: 'expo', token }).catch(() => {})
}

/** My chores plus their labels; refreshes every 15s so the parent sees "I did it!" taps. */
export function useChores(me?: Address) {
  const { canRead } = useAccount()
  const chain = useQuery({ queryKey: ['chores', me], queryFn: async () => (await listEscrows(me!, 'chore')).escrows, enabled: !!me, refetchInterval: 15_000 })
  // ponytail: newest 50 only (the route's cap); older ones fall back to this phone's copy.
  const ids = (chain.data ?? []).slice(0, 50).map((e) => e.id).join(',')
  // Only with a read session: polling labels must never open the wallet on its own.
  const saved = useQuery({
    queryKey: ['chore-meta', ids],
    queryFn: () => api<Saved>(`/api/chores?ids=${ids}`).catch((): Saved => ({})),
    enabled: canRead && !!ids,
    refetchInterval: 15_000,
  })
  const metaOf = (id: Address): ChoreMeta => {
    const s = saved.data?.[id]
    const l = localMeta(id)
    return { t: s?.title || l?.t || 'A chore', due: s?.due || l?.due || 0, doneAt: s?.doneAt || 0 }
  }
  const refetch = () => Promise.all([chain.refetch(), saved.refetch()])
  return { chores: chain.data, error: chain.error, loading: chain.isPending && !!me, refreshing: chain.isRefetching, refetch, metaOf }
}

/** Tell the server the chore was paid (streaks + kid's push); at 3/5/10 weeks offer a bonus. Never auto-pays. */
async function markPaid(id: Address, kid: Address, sig: string) {
  const r = await api<{ streak: number; milestone: boolean }>('/api/chores', 'POST', { action: 'paid', id, sig }).catch(() => null)
  if (!r?.milestone) return
  const note = encodeURIComponent(`🔥 ${r.streak}-week chore streak bonus`)
  Alert.alert(`🔥 ${r.streak}-week streak!`, 'A paid chore every week. Add a streak bonus?', [
    { text: 'Not now', style: 'cancel' },
    { text: 'Add a bonus', onPress: () => router.push(`/send?to=${kid}&note=${note}` as Href) },
  ])
}

export type BoardRow = { kid: Address; done: number; paid: number; streak: number; earned: number }

/** Family board (every kid of every parent in my chores); same 15s poll as the list. */
export function useChoreBoard(me?: Address) {
  const { canRead } = useAccount()
  return useQuery({ queryKey: ['chore-board', me], queryFn: () => api<BoardRow[]>('/api/chores?board=1'), enabled: canRead && !!me, refetchInterval: 15_000 })
}

export const dueLabel = (t: number) => {
  const d = Math.round((new Date(t * 1000).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86_400_000)
  return d <= 0 ? 'today' : d === 1 ? 'tomorrow' : new Date(t * 1000).toLocaleDateString(undefined, { weekday: 'long' })
}

type Fn = 'pay' | 'refund' | 'done'
/** What I can do next with chore `e`: a button (`fn`) or just a status. */
export type ChoreStep = { label: string; fn?: Fn; brand?: boolean; tone?: 'warn' | 'good' | 'muted' }

/** Chore state for me + the action behind its button. `onSettled` = the money moved (the chore is gone). */
export function useChore(e: Escrow, me: Address | undefined, meta: ChoreMeta, onDone: () => void, onSettled?: (fn: 'pay' | 'refund') => void) {
  const now = useNow(30_000)
  const action = useAction()
  const iDo = same(e.to, me), iCheck = same(e.from, me)
  const expired = now >= e.expiresAt
  const said = meta.doneAt > 0

  let step: ChoreStep
  if (iCheck && expired) step = { label: 'Take it back', fn: 'refund' }
  else if (iCheck) step = { label: 'Looks good — pay', fn: 'pay', brand: said }
  else if (iDo && !expired && !said) step = { label: 'I did it!', fn: 'done', brand: true }
  else if (iDo && !expired) step = { label: 'Waiting for OK', tone: 'warn' }
  else step = { label: "Time's up", tone: 'muted' }

  async function act() {
    const fn = step.fn
    if (!fn) return
    const ok = await action.run(async () => {
      if (fn === 'done') await api('/api/chores', 'POST', { action: 'done', id: e.id })
      else if (fn === 'refund') await refundEscrow(e.id)
      else return e.approved ? releaseEscrow(e.id) : approveAndRelease(e.id)
      return 'ok'
    })
    if (!ok) return
    if (fn === 'done') void subscribePush() // kid hears about the next chore
    if (fn === 'pay') {
      void recordPayment(e.to, e.amount)
      void markPaid(e.id, e.to, ok)
    }
    if (fn !== 'done') onSettled?.(fn)
    onDone()
  }

  return { ...action, step, act, iDo, iCheck, said, expired }
}
