import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { Line, Path, Svg } from 'react-native-svg'
import { useCSSVariable } from 'uniwind'
import { Amount, Band, CoinGeckoNote, Ico, IconTile, Screen } from '../components/ui'
import { useAccount } from '../lib/chain/account'
import { loadActivity } from '../lib/chain/activity'
import { formatMoney } from '../lib/chain/money'
import { useRates } from '../lib/rates'
import { categoryOf, type Category } from '../lib/ui/categories'

// Web app/src/app/(tabs)/spends (a tab there; a stack screen from Home here).
const W = 320
const H = 120

/** Running total of spend across the month's days. */
function Chart({ daily, upTo }: { daily: bigint[]; upTo: number }) {
  const [line, brand, soft] = useCSSVariable(['--color-line', '--color-brand', '--color-brand-soft']).map(String)
  const pts: number[] = []
  for (const v of daily.slice(0, upTo)) pts.push((pts.at(-1) ?? 0) + Number(v))
  const max = Math.max(pts.at(-1) ?? 0, 1)
  const x = (i: number) => (daily.length > 1 ? (i / (daily.length - 1)) * W : 0)
  const y = (v: number) => H - 8 - (v / max) * (H - 16)
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const last = pts.length - 1
  return (
    <View className="gap-2 px-5" accessibilityLabel="Spending through the month">
      <Svg width="100%" height={128} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        {[0.25, 0.5, 0.75].map((f) => (
          <Line key={f} x1={0} x2={W} y1={H * f} y2={H * f} stroke={line} strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />
        ))}
        {last >= 0 ? (
          <>
            <Path d={`${d} L${x(last)},${H} L0,${H} Z`} fill={soft} />
            <Path d={d} fill="none" stroke={brand} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </>
        ) : null}
      </Svg>
      <View className="flex-row justify-between">
        {[1, Math.ceil(daily.length / 2), daily.length].map((n) => (
          <Text key={n} className="font-sans text-xs text-muted">{n}</Text>
        ))}
      </View>
    </View>
  )
}

const monthKey = (d: Date) => d.getFullYear() * 12 + d.getMonth()

export default function Spends() {
  const me = useAccount().profile?.address
  useRates()
  const { data: items } = useQuery({ queryKey: ['spends', me], queryFn: () => loadActivity(me!).catch(() => []), enabled: !!me })
  const [month, setMonth] = useState(() => monthKey(new Date()))

  const year = Math.floor(month / 12)
  const m = month % 12
  const days = new Date(year, m + 1, 0).getDate()
  const now = new Date()
  const upTo = month === monthKey(now) ? now.getDate() : month > monthKey(now) ? 0 : days
  const sent = (items ?? []).filter((i) => i.dir === 'out' && monthKey(new Date(i.time)) === month)

  const daily = Array.from({ length: days }, () => 0n)
  const byCat = new Map<string, { cat: Category; total: bigint }>()
  let total = 0n
  for (const i of sent) {
    daily[new Date(i.time).getDate() - 1] += i.amount
    total += i.amount
    const cat = categoryOf(i.hash)
    const e = byCat.get(cat.id) ?? { cat, total: 0n }
    e.total += i.amount
    byCat.set(cat.id, e)
  }
  const cats = [...byCat.values()].sort((a, b) => (b.total > a.total ? 1 : -1))
  const pct = (v: bigint) => (total ? Number((v * 1000n) / total) / 10 : 0)
  const name = new Date(year, m).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  const atNow = month >= monthKey(now)

  return (
    <Screen wide title="Spends" back="/home">
      <View className="flex-row items-center justify-between px-3">
        <Pressable onPress={() => setMonth(month - 1)} accessibilityRole="button" accessibilityLabel="Previous month" className="size-11 items-center justify-center rounded-full active:bg-surface-2">
          <View style={{ transform: [{ rotate: '180deg' }] }}>
            <Ico name="chevron" size={24} />
          </View>
        </Pressable>
        <Text className="font-sans-semibold text-base text-ink">{name}</Text>
        <Pressable onPress={() => setMonth(month + 1)} disabled={atNow} accessibilityRole="button" accessibilityLabel="Next month" className={`size-11 items-center justify-center rounded-full active:bg-surface-2 ${atNow ? 'opacity-30' : ''}`}>
          <Ico name="chevron" size={24} />
        </Pressable>
      </View>

      <View className="items-center gap-2 px-5">
        <Text className="font-sans text-sm text-muted">You sent</Text>
        {items === undefined ? <View className="h-14 w-48 rounded-2xl bg-surface-2" /> : <Amount value={formatMoney(total)} />}
      </View>

      <Chart daily={daily} upTo={upTo} />

      <View>
        <Band>By category</Band>
        {items !== undefined && cats.length === 0 ? <Text className="px-5 py-6 text-center font-sans text-sm text-muted">No spending this month. Nice and calm.</Text> : null}
        {cats.map(({ cat, total: t }) => (
          <View key={cat.id} className="min-h-16 flex-row items-center gap-4 px-5 py-3">
            <IconTile name={cat.icon} size={44} />
            <View className="min-w-0 flex-1 gap-1.5">
              <View className="flex-row justify-between gap-2">
                <Text className="font-sans-semibold text-base text-ink">{cat.label}</Text>
                <Text className="font-display text-lg text-ink" style={{ fontVariant: ['tabular-nums'] }}>{formatMoney(t)}</Text>
              </View>
              <View className="flex-row items-center gap-2">
                <View className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
                  <View className="h-full rounded-full bg-brand" style={{ width: `${pct(t)}%` }} />
                </View>
                <Text className="w-12 text-right font-sans text-xs text-muted" style={{ fontVariant: ['tabular-nums'] }}>{pct(t)}%</Text>
              </View>
            </View>
          </View>
        ))}
      </View>

      <View className="items-center">
        <CoinGeckoNote />
      </View>
    </Screen>
  )
}
