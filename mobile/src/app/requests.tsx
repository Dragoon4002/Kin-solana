import { useQuery } from '@tanstack/react-query'
import { router, type Href } from 'expo-router'
import { useState } from 'react'
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native'
import { useCSSVariable } from 'uniwind'
import { Avatar, Button, Card, Chip, CoinGeckoNote, ErrorText, IconTile, Label, Screen } from '../components/ui'
import { unlock, useAccount } from '../lib/chain/account'
import { ago } from '../lib/chain/activity'
import { humanError } from '../lib/chain/errors'
import { formatMoney } from '../lib/chain/money'
import { listRequests, remindRequest, settleRequest, type MoneyRequest } from '../lib/social/contacts'
import { canRemind, dueLabel } from '../lib/social/reminders'
import { useRates } from '../lib/rates'

// Requests (web app/requests): pay or decline what people asked you for; track what you asked.
// Skipped vs web: message button (no /messages on mobile). Pay opens Send (it settles the request).

const STATUS = { open: 'Waiting', paid: 'Paid ✓', declined: 'Declined' } as const

/** Open requests with a date first, soonest (overdue) on top; the rest keep newest-first. */
const rank = (r: MoneyRequest) => (r.status === 'open' && r.due ? r.due : Number.MAX_SAFE_INTEGER)
const byDue = (a: MoneyRequest, b: MoneyRequest) => rank(a) - rank(b)

function DueChip({ r }: { r: MoneyRequest }) {
  if (r.status !== 'open' || !r.due) return null
  const label = dueLabel(r.due)
  return <Chip tone={label === 'Overdue' ? 'bad' : 'warn'}>{label}</Chip>
}

/** Chat-style money bubble: theirs = surface, mine = brand. */
function Bubble({ mine, amount, note }: { mine?: boolean; amount: string; note?: string }) {
  return (
    <View className={mine ? 'items-end' : 'items-start'}>
      <View className={`max-w-[85%] rounded-[28px] px-5 py-4 ${mine ? 'rounded-br-lg bg-brand' : 'rounded-bl-lg border border-line bg-surface'}`}>
        <Text className={`font-display text-4xl ${mine ? 'text-brand-ink' : 'text-ink'}`} style={{ fontVariant: ['tabular-nums'] }}>{amount}</Text>
        {note ? <Text className={`mt-2 font-sans text-base ${mine ? 'text-brand-ink' : 'text-ink'}`}>{note}</Text> : null}
      </View>
    </View>
  )
}

export default function Requests() {
  useRates()
  const brand = String(useCSSVariable('--color-brand'))
  const { profile, canRead } = useAccount()
  const q = useQuery({ queryKey: ['requests', profile?.address], queryFn: listRequests, enabled: canRead })
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')

  async function act(id: string, fn: () => Promise<unknown>) {
    setBusy(id)
    setErr('')
    try {
      await fn()
    } catch (e) {
      if (!String(e).includes('429')) setErr(humanError(e)) // 429 = already reminded recently
    } finally {
      setBusy('')
      void q.refetch()
    }
  }

  const pay = (r: MoneyRequest) =>
    router.push(`/send?to=${r.from.name || r.from.address}&amt=${r.amount}&note=${encodeURIComponent(r.note)}&req=${r.id}` as Href)

  const incoming = q.data?.incoming ?? []
  const open = incoming.filter((r) => r.status === 'open').sort(byDue)
  const done = incoming.filter((r) => r.status !== 'open')
  const outgoing = [...(q.data?.outgoing ?? [])].sort(byDue)

  return (
    <Screen
      scroll={false}
      title="Requests"
      back="/home"
      action={
        <Pressable accessibilityRole="link" onPress={() => router.push('/request')} className="h-11 justify-center rounded-full bg-brand-soft px-4 active:scale-95">
          <Text className="font-sans-semibold text-sm text-brand">+ Ask</Text>
        </Pressable>
      }
    >
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-5 pb-8"
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} colors={[brand]} tintColor={brand} />}
      >
        <ErrorText>{err || (q.error ? humanError(q.error) : '')}</ErrorText>

        {!canRead ? (
          <Card className="items-center gap-3">
            <Text className="text-center font-sans-semibold text-base text-ink">Your requests are private</Text>
            <Button title="Unlock" onPress={() => unlock().catch((e) => setErr(humanError(e)))} />
          </Card>
        ) : q.isPending ? (
          <View className="gap-4 py-2" accessibilityState={{ busy: true }} accessibilityLabel="Loading">
            {[0, 1, 2].map((i) => (
              <View key={i} className="flex-row items-center gap-4">
                <View className="size-11 rounded-full bg-surface-2" />
                <View className="h-4 w-40 rounded-full bg-surface-2" />
              </View>
            ))}
          </View>
        ) : !incoming.length && !outgoing.length && !q.error ? (
          <View className="items-center gap-2 py-16">
            <IconTile name="request" size={64} />
            <Text className="font-sans-semibold text-base text-ink">No requests yet</Text>
            <Text className="text-center font-sans text-sm text-muted">When someone asks you for money, it shows up here.</Text>
          </View>
        ) : null}

        {[...open, ...done].map((r, i, all) => (
          <View key={r.id} className={`gap-3 pb-5 ${i < all.length - 1 ? 'border-b border-line' : ''}`}>
            <View className="min-h-11 flex-row items-center gap-2">
              <Avatar name={r.from.name} size={24} />
              <Text numberOfLines={1} className="shrink font-sans text-sm text-muted">
                <Text className="font-sans-semibold text-ink">@{r.from.name || 'someone'}</Text> · {ago(r.at)}
              </Text>
              <View className="ml-auto"><DueChip r={r} /></View>
            </View>
            <Bubble amount={formatMoney(BigInt(r.amount))} note={r.note} />
            {r.status === 'open' ? (
              <View className="flex-row gap-3">
                <View className="flex-1">
                  <Button kind="ghost" title="Decline" busy={busy === r.id} disabled={!!busy} onPress={() => act(r.id, () => settleRequest(r.id, 'declined'))} />
                </View>
                <View className="flex-[2]">
                  <Button title={`Pay ${formatMoney(BigInt(r.amount))}`} disabled={!!busy} onPress={() => pay(r)} />
                </View>
              </View>
            ) : (
              <Chip tone={r.status === 'paid' ? 'good' : 'muted'}>{r.status === 'paid' ? 'You paid ✓' : 'You declined'}</Chip>
            )}
          </View>
        ))}

        {outgoing.length ? (
          <View className="mt-4 gap-4">
            <Label>You asked</Label>
            {outgoing.map((r) => (
              <View key={r.id} className="gap-1">
                <Bubble mine amount={formatMoney(BigInt(r.amount))} note={r.note} />
                <View className="flex-row flex-wrap items-center justify-end gap-1.5">
                  <Text className="font-sans text-sm text-muted">@{r.to.name || 'someone'} · {ago(r.at)}</Text>
                  <DueChip r={r} />
                  {!(r.status === 'open' && r.due) ? (
                    <Chip tone={r.status === 'paid' ? 'good' : r.status === 'declined' ? 'muted' : 'warn'}>{STATUS[r.status]}</Chip>
                  ) : null}
                </View>
                {r.status === 'open' ? (
                  canRemind(r.remindedAt) ? (
                    <Pressable accessibilityRole="button" disabled={!!busy} onPress={() => act(r.id, () => remindRequest(r.id))}
                      className={`h-11 justify-center self-end rounded-full bg-brand-soft px-5 ${busy ? 'opacity-60' : 'active:scale-95'}`}>
                      <Text className="font-sans-semibold text-sm text-brand">{busy === r.id ? 'Reminding…' : `Remind @${r.to.name || 'them'}`}</Text>
                    </Pressable>
                  ) : (
                    <View className="self-end"><Chip tone="muted">Reminded ✓</Chip></View>
                  )
                ) : null}
              </View>
            ))}
          </View>
        ) : null}

        <CoinGeckoNote />
      </ScrollView>
    </Screen>
  )
}
