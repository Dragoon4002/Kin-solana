import { useQuery } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { router } from 'expo-router'
import { useState } from 'react'
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, SectionList, Text, View } from 'react-native'
import { useCSSVariable } from 'uniwind'
import { Moment } from '../../components/activity/Moment'
import { ActivityRow } from '../../components/core/ActivityRow'
import { Band, Chip, CoinGeckoNote, ErrorText, IconTile, Row, Screen, Tabs } from '../../components/ui'
import { useAccount } from '../../lib/chain/account'
import { ago, cachedPayments, loadActivity, type Item } from '../../lib/chain/activity'
import type { Address } from '../../lib/chain/chain'
import { humanError } from '../../lib/chain/errors'
import { formatMoney } from '../../lib/chain/money'
import { listEscrows, same } from '../../lib/chain/programs'
import { refundEscrow } from '../../lib/chain/tx'
import { usePrivate } from '../../lib/ui/privacy'
import { useRates } from '../../lib/rates'

type Filter = 'all' | 'out' | 'in'
const FILTERS = [['all', 'All'], ['out', 'Sent'], ['in', 'Received']] as const

// ponytail: rough bank-wire cost (3% + $5 per transfer) — an estimate, labelled as such in the UI.
const WIRE_FLAT = 5_000_000n // $5 in base units
const wireSavings = (sent: bigint[]) => sent.reduce((a, v) => a + (v * 3n) / 100n + WIRE_FLAT, 0n)

/** My unclaimed pay links (dated ones are gift links, shown in Gifts). */
async function pendingLinks(me: Address) {
  const { escrows } = await listEscrows(me, 'link')
  return escrows
    .filter((l) => same(l.from, me) && !l.unlockAt)
    .map((l) => ({ id: l.id, amount: l.amount, expired: Date.now() >= l.expiresAt * 1000, when: ago(l.expiresAt * 1000) }))
}

function dayLabel(ms: number) {
  const d = new Date(ms).toDateString()
  if (d === new Date().toDateString()) return 'Today'
  if (d === new Date(Date.now() - 86_400_000).toDateString()) return 'Yesterday'
  return new Date(ms).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
}

function byDay(items: Item[]) {
  const out: { title: string; data: Item[] }[] = []
  for (const i of items) {
    const t = dayLabel(i.time)
    if (out.at(-1)?.title === t) out.at(-1)!.data.push(i)
    else out.push({ title: t, data: [i] })
  }
  return out
}

const Skeleton = ({ className }: { className: string }) => <View className={`rounded-full bg-surface-2 ${className}`} />

export default function Activity() {
  const me = useAccount().profile?.address
  const brand = String(useCSSVariable('--color-brand'))
  const hide = usePrivate()
  useRates()
  const [filter, setFilter] = useState<Filter>('all')
  const [busy, setBusy] = useState<Address | null>(null)
  const [err, setErr] = useState('')
  const q = useQuery({
    queryKey: ['activity', me],
    queryFn: () => loadActivity(me!),
    enabled: !!me,
    refetchInterval: 15_000,
    // This session's last list right away (unlabelled → "…" until names load).
    placeholderData: () => (me ? cachedPayments(me)?.map((r) => ({ ...r, who: '…', when: ago(r.time) })) : undefined),
  })
  const links = useQuery({ queryKey: ['pendingLinks', me], queryFn: () => pendingLinks(me!), enabled: !!me, refetchInterval: 15_000 })
  const items = q.data

  async function takeBack(id: Address) {
    setBusy(id)
    setErr('')
    try {
      await refundEscrow(id)
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      void links.refetch()
      void q.refetch()
    } catch (e) {
      setErr(humanError(e))
    } finally {
      setBusy(null)
    }
  }

  const saved = items ? wireSavings(items.filter((i) => i.dir === 'out').map((i) => i.amount)) : 0n
  const shown = items?.filter((i) => filter === 'all' || i.dir === filter) ?? []
  const moments = items?.slice(0, 8) ?? []
  const pending = links.data ?? []

  const header = (
    <View className="gap-4 pb-2">
      {saved > 0n && !hide ? (
        <View className="items-start gap-1 px-5">
          <Chip tone="good">{`You saved about ${formatMoney(saved)} vs a bank wire`}</Chip>
          <Text className="px-1 font-sans text-xs text-muted">Estimate: banks often charge 3% + $5 per transfer.</Text>
        </View>
      ) : null}

      {!items ? (
        <View className="gap-3" accessibilityState={{ busy: true }} accessibilityLabel="Loading">
          <Skeleton className="mx-5 h-7 w-32" />
          <View className="flex-row gap-3 overflow-hidden px-5">
            {[0, 1, 2, 3].map((i) => <View key={i} className="h-40 w-36 rounded-[28px] bg-surface-2" />)}
          </View>
        </View>
      ) : null}

      {moments.length ? (
        <View className="gap-2">
          <Text className="min-h-11 px-5 py-3 font-mono text-xs font-bold uppercase tracking-[0.2em] text-muted">Moments</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={156} decelerationRate="fast" contentContainerClassName="gap-3 px-5 pb-3 pt-1">
            {moments.map((i) => <Moment key={i.hash} item={i} />)}
          </ScrollView>
        </View>
      ) : null}

      {pending.length ? (
        <View>
          <Band>Links waiting to be collected</Band>
          {pending.map((l) => (
            <Row
              key={l.id}
              icon={<IconTile name="link" size={44} />}
              title={formatMoney(l.amount)}
              sub={l.expired ? `Not collected · expired ${l.when}` : `You can take it back ${l.when}`}
              trail={l.expired ? (
                <Pressable accessibilityRole="button" disabled={!!busy} onPress={() => takeBack(l.id)}
                  className={`h-11 min-w-28 items-center justify-center rounded-full bg-brand-soft px-4 ${busy ? 'opacity-60' : 'active:scale-95'}`}>
                  {busy === l.id ? <ActivityIndicator color={brand} /> : <Text className="font-sans-semibold text-sm text-brand">Take it back</Text>}
                </Pressable>
              ) : undefined}
            />
          ))}
        </View>
      ) : null}

      <View className="gap-2 px-5">
        <ErrorText>{err || (q.error && !items ? humanError(q.error) : null)}</ErrorText>
        <Tabs value={filter} options={FILTERS} onChange={setFilter} />
      </View>
    </View>
  )

  return (
    <Screen
      wide
      scroll={false}
      back="/home"
      title="Activity"
      action={
        <Pressable accessibilityRole="link" onPress={() => router.push('/requests')} className="h-11 justify-center rounded-full bg-surface-2 px-4 active:scale-95">
          <Text className="font-sans-semibold text-sm text-ink">Requests</Text>
        </Pressable>
      }
    >
      <SectionList
        className="flex-1"
        contentContainerClassName="pb-8"
        sections={byDay(shown)}
        keyExtractor={(i) => i.hash}
        stickySectionHeadersEnabled={false}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => (void q.refetch(), void links.refetch())} colors={[brand]} tintColor={brand} />}
        ListHeaderComponent={header}
        renderSectionHeader={({ section }) => (
          <Text className="px-5 pb-1 pt-4 font-sans-semibold text-xs uppercase tracking-wider text-muted">{section.title}</Text>
        )}
        renderItem={({ item }) => <ActivityRow item={item} />}
        ListEmptyComponent={
          !items ? (
            <View className="gap-4 px-5 py-2">
              {[0, 1, 2, 3, 4].map((i) => (
                <View key={i} className="flex-row items-center gap-4">
                  <View className="size-11 rounded-full bg-surface-2" />
                  <Skeleton className="h-4 w-40" />
                </View>
              ))}
            </View>
          ) : (
            <Text className="px-5 py-6 text-center font-sans text-sm text-muted">
              {items.length === 0 ? 'No payments yet. Money you send or get shows up here.' : 'Nothing here yet.'}
            </Text>
          )
        }
        ListFooterComponent={<View className="px-5 pt-4"><CoinGeckoNote /></View>}
      />
    </Screen>
  )
}
