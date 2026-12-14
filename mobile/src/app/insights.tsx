import { useQuery } from '@tanstack/react-query'
import { router, useIsFocused } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useId, useMemo, useState } from 'react'
import { PanResponder, type GestureResponderEvent, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Defs, Line, Pattern, Rect, Svg } from 'react-native-svg'
import { useCSSVariable } from 'uniwind'
import { Amount, Avatar, Button, Chip, CoinGeckoNote, goBack, Ico, OnSheet, Sheet } from '../components/ui'
import { connect, useAccount } from '../lib/chain/account'
import { loadActivity, type Item } from '../lib/chain/activity'
import { FX, formatMoney, fromLocal, getCurrency, toDollars } from '../lib/chain/money'
import { useRates } from '../lib/rates'
import { usePrivate } from '../lib/ui/privacy'

// Money in & out: light card (income chart + weekly/monthly) over the dark page (budget slider + this month's in/out).
const DAY = 86_400_000
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const LABEL_H = 36 // income box floor: fits the day label
const BAR_H = 110 // tallest in+out stack above the floor

const sum = (items: Item[], dir: Item['dir'], from: number, to: number) =>
  items.reduce((t, i) => (i.dir === dir && i.time >= from && i.time < to ? t + i.amount : t), 0n)
/** % change, null when there is nothing to compare with. */
const change = (now: bigint, before: bigint) => (before ? (Number(now - before) / Number(before)) * 100 : null)
const pctText = (p: number) => `${p >= 0 ? '+' : ''}${p.toFixed(1)}%`

/** Diagonal stripes filling the parent (parent sets size + overflow-hidden). */
function Hatch({ color }: { color: string }) {
  const id = `h${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  return (
    <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
      <Defs>
        <Pattern id={id} width={7} height={7} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <Line x1={0} y1={0} x2={0} y2={7} stroke={color} strokeWidth={2.5} />
        </Pattern>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  )
}

/** ↗ good / ↘ bad pill with the % change. */
function Delta({ p }: { p: number | null }) {
  if (p === null) return null
  return (
    <Chip tone={p >= 0 ? 'good' : 'bad'} icon={p >= 0 ? 'send' : 'request'}>
      {pctText(p)}
    </Chip>
  )
}

/** Nice round step for the slider (1/2/5 × 10^k), ~100 stops across `max`. */
const stepFor = (max: number) => {
  const p = 10 ** Math.floor(Math.log10(Math.max(max / 100, 1)))
  return [1, 2, 5, 10].map((k) => k * p).find((s) => max / s <= 100) ?? p
}

export default function Insights() {
  const { profile } = useAccount()
  const me = profile?.address
  const insets = useSafeAreaInsets()
  const focused = useIsFocused()
  const hide = usePrivate()
  useRates()
  const [bad, muted, sheetMuted] = useCSSVariable(['--color-bad', '--color-muted', '--color-sheet-muted']).map(String)
  // same key + fn as ActivityFeed: shares its cache
  const { data: items, isError, refetch } = useQuery({ queryKey: ['activity', me], queryFn: () => loadActivity(me!), enabled: !!me })
  const loading = !!me && items === undefined && !isError
  const list = items ?? []
  const money = (u: bigint) => (hide ? '••••' : formatMoney(u))
  const signed = (u: bigint) => (hide ? '••••' : `${u < 0n ? '−' : '+'}${formatMoney(u < 0n ? -u : u)}`)

  // last 7 days, oldest first; today last
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const t0 = today.getTime()
  const days = Array.from({ length: 7 }, (_, k) => {
    const from = t0 - (6 - k) * DAY
    return { label: DAYS[new Date(from).getDay()], in: sum(list, 'in', from, from + DAY), out: sum(list, 'out', from, from + DAY), prevIn: sum(list, 'in', from - DAY, from) }
  })
  const max = Math.max(1, ...days.map((d) => Number(d.in + d.out)))
  const todayChange = change(days[6].in, days[6].prevIn)
  // chips over today and the busiest earlier day (reference shows a couple)
  const busiest = days.slice(0, 6).reduce((b, d, i) => (d.in > days[b].in ? i : b), 0)
  const chipAt = new Set([6, busiest])

  const end = t0 + DAY
  const week = sum(list, 'in', end - 7 * DAY, end)
  const prevWeek = sum(list, 'in', end - 14 * DAY, end - 7 * DAY)
  const month = sum(list, 'in', end - 30 * DAY, end)
  const prevMonth = sum(list, 'in', end - 60 * DAY, end - 30 * DAY)

  // this calendar month
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1).getTime()
  const monthIn = sum(list, 'in', monthStart, end)
  const monthOut = sum(list, 'out', monthStart, end)

  // Budget in local currency (snaps to round numbers), saved per currency.
  const currency = getCurrency()
  const rate = FX[currency] ?? 1
  const spentLocal = toDollars(monthOut) * rate
  const scaleRaw = Math.max(spentLocal * 2, 1000 * rate)
  const step = stepFor(scaleRaw)
  const scale = Math.ceil(scaleRaw / step) * step
  const key = `kin.budget.${currency}`
  const [budget, setBudget] = useState(() => Number(localStorage.getItem(key)) || Math.round(scale / 2 / step) * step)
  const budgetUnits = fromLocal(String(budget))
  const left = budgetUnits - monthOut
  const used = budgetUnits ? Math.round((Number(monthOut) / Number(budgetUnits)) * 100) : 0
  const [info, setInfo] = useState(false)

  // Touch/drag anywhere on the track sets the budget (children ignore touches so locationX is track-relative).
  const [trackW, setTrackW] = useState(0)
  const pan = useMemo(() => {
    const at = (e: GestureResponderEvent) => {
      const x = Math.min(Math.max(e.nativeEvent.locationX, 0), trackW)
      setBudget(Math.max(Math.round(((x / Math.max(trackW, 1)) * scale) / step) * step, step))
    }
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: at,
      onPanResponderMove: at,
    })
  }, [trackW, scale, step])
  useEffect(() => {
    const t = setTimeout(() => localStorage.setItem(key, String(budget)), 400) // save once the drag settles
    return () => clearTimeout(t)
  }, [budget, key])
  const nudge = (d: number) => setBudget(Math.min(Math.max(budget + d * step, step), scale))
  const frac = (v: number) => Math.min(Math.max(v / scale, 0), 1) * trackW
  const spentX = frac(spentLocal)
  const budgetX = frac(budget)

  const name = profile?.name ? `@${profile.name}` : ''

  return (
    <View className="flex-1 bg-bg">
      {focused ? <StatusBar style="dark" /> : null}
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 32 }} showsVerticalScrollIndicator={false}>
        <OnSheet className="gap-5 px-5 pb-6" style={{ paddingTop: Math.max(16, insets.top), borderBottomLeftRadius: 36, borderBottomRightRadius: 36 }}>
          <Pressable onPress={() => goBack('/explore')} accessibilityRole="button" accessibilityLabel="Back" className="h-11 w-16 items-center justify-center rounded-full bg-surface active:scale-95">
            <View style={{ transform: [{ rotate: '180deg' }] }}>
              <Ico name="chevron" size={22} className="text-ink" />
            </View>
          </Pressable>

          <View className="flex-row items-start gap-3">
            <View className="min-w-0 flex-1 gap-1">
              <Text numberOfLines={1} adjustsFontSizeToFit className="font-sans-semibold text-4xl tracking-tight text-ink">
                Hello{name ? `, ${name}` : ''} 👋
              </Text>
              <Text className="font-sans text-base text-ink">Your income for today</Text>
              {loading ? (
                <View className="h-6 w-32 rounded-full bg-surface-2" />
              ) : me ? (
                <View className="flex-row items-center gap-2">
                  <Text className="font-sans-semibold text-lg text-ink">{money(days[6].in)}</Text>
                  {todayChange !== null ? <Text className="font-sans text-sm text-muted">{pctText(todayChange)} vs yesterday</Text> : null}
                </View>
              ) : null}
            </View>
            <Avatar name={profile?.name} size={60} />
          </View>

          {!me ? (
            <View className="gap-3 rounded-3xl bg-surface p-5">
              <Text className="font-sans text-base text-ink">Open your account to see the money coming in and going out.</Text>
              <Button kind="primary" title="Open my account" onPress={() => void connect().catch(() => {})} />
            </View>
          ) : (
            <>
              {/* 7-day bars: outlined income box (day label inside), striped money-out block on top; today solid */}
              <View className="flex-row items-end gap-2" style={{ height: LABEL_H + BAR_H + 30 }} accessibilityLabel="Money in and out, last 7 days">
                {days.map((d, i) => {
                  const isToday = i === 6
                  const outH = loading ? 0 : (Number(d.out) / max) * BAR_H
                  const inH = LABEL_H + (loading ? 20 + i * 6 : (Number(d.in) / max) * BAR_H)
                  const p = chipAt.has(i) && !loading && !hide ? change(d.in, d.prevIn) : null
                  return (
                    <View key={i} className="flex-1 items-stretch justify-end gap-1">
                      {p !== null ? (
                        <View className={`flex-row items-center gap-0.5 self-center rounded-full px-1.5 py-0.5 ${p >= 0 ? 'bg-good-soft' : 'bg-bad-soft'}`}>
                          <Ico name={p >= 0 ? 'send' : 'request'} size={10} className={p >= 0 ? 'text-good' : 'text-bad'} />
                          <Text className={`font-sans-semibold text-[10px] ${p >= 0 ? 'text-good' : 'text-bad'}`}>{pctText(p)}</Text>
                        </View>
                      ) : null}
                      {outH >= 2 ? (
                        <View className="overflow-hidden rounded-xl bg-bad-soft" style={{ height: outH }}>
                          <Hatch color={bad} />
                        </View>
                      ) : null}
                      <View
                        className={`items-center justify-end rounded-2xl pb-2 ${loading ? 'bg-surface-2' : isToday ? 'bg-brand' : 'border border-line bg-surface'}`}
                        style={{ height: inH }}
                      >
                        <Text className={`font-sans-medium text-xs ${isToday ? 'text-brand-ink' : 'text-ink'}`}>{d.label}</Text>
                      </View>
                    </View>
                  )
                })}
              </View>
              <View className="-mt-2 flex-row items-center gap-4">
                <View className="flex-row items-center gap-1.5">
                  <View className="size-3 rounded border border-line bg-surface" />
                  <Text className="font-sans text-xs text-muted">Money in</Text>
                </View>
                <View className="flex-row items-center gap-1.5">
                  <View className="size-3 overflow-hidden rounded bg-bad-soft">
                    <Hatch color={bad} />
                  </View>
                  <Text className="font-sans text-xs text-muted">Money out</Text>
                </View>
                {isError ? (
                  <Pressable onPress={() => void refetch()} accessibilityRole="button" className="ml-auto min-h-11 justify-center">
                    <Text className="font-sans-semibold text-xs text-ink">Couldn&apos;t load. Retry</Text>
                  </Pressable>
                ) : items?.length === 0 ? (
                  <Text className="ml-auto font-sans text-xs text-muted">Nothing yet this week</Text>
                ) : null}
              </View>

              <View className="flex-row gap-4">
                {(
                  [
                    ['Weekly', week, prevWeek],
                    ['Monthly', month, prevMonth],
                  ] as const
                ).map(([label, now, before]) => (
                  <View key={label} className="min-w-0 flex-1 gap-1">
                    <Text className="font-sans text-sm text-muted">{label}</Text>
                    {loading ? (
                      <View className="h-9 w-28 rounded-xl bg-surface-2" />
                    ) : (
                      <Text numberOfLines={1} adjustsFontSizeToFit className="font-sans-semibold text-3xl tracking-tight text-ink" style={{ fontVariant: ['tabular-nums'] }}>
                        {money(now)}
                      </Text>
                    )}
                    {!loading ? (
                      <View className="flex-row flex-wrap items-center gap-1.5">
                        <Delta p={change(now, before)} />
                        <Text numberOfLines={1} className="font-sans text-xs text-muted">{signed(now - before)}</Text>
                      </View>
                    ) : null}
                  </View>
                ))}
              </View>
            </>
          )}
        </OnSheet>

        {/* notch under the card */}
        <View className="items-center">
          <View className="h-5 w-12 items-center justify-center rounded-b-2xl bg-sheet">
            <View style={{ transform: [{ rotate: '-90deg' }] }}>
              <Ico name="chevron" size={14} color={sheetMuted} />
            </View>
          </View>
        </View>

        {me ? (
          <View className="gap-4 px-5 pt-3">
            <View className="flex-row items-center justify-between">
              <Text className="font-sans-medium text-lg text-ink">Set your budget</Text>
              <Pressable onPress={() => setInfo(true)} accessibilityRole="button" accessibilityLabel="About the budget" className="size-11 items-center justify-center rounded-full border border-line active:scale-95">
                <Text className="font-sans-semibold text-base text-ink">i</Text>
              </Pressable>
            </View>

            {/* red = spent this month, stripes = left of budget, thumb = budget */}
            <View
              {...pan.panHandlers}
              onLayout={(e) => setTrackW(e.nativeEvent.layout.width)}
              className="h-11 justify-center"
              accessible
              accessibilityRole="adjustable"
              accessibilityLabel="Monthly budget"
              accessibilityValue={{ text: hide ? 'hidden' : formatMoney(budgetUnits) }}
              accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
              onAccessibilityAction={(e) => nudge(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
            >
              <View pointerEvents="none" className="h-7 overflow-hidden rounded-full bg-surface">
                {budgetX > spentX ? (
                  <View className="absolute inset-y-0 overflow-hidden" style={{ left: spentX, width: budgetX - spentX }}>
                    <Hatch color={muted} />
                  </View>
                ) : null}
                <View className="absolute inset-y-0 left-0 rounded-full bg-bad" style={{ width: spentX }} />
              </View>
              {trackW ? (
                <View pointerEvents="none" className="absolute size-11 items-center justify-center rounded-full bg-ink" style={{ left: Math.min(Math.max(budgetX - 22, 0), trackW - 44) }}>
                  <View className="size-3 rounded-full bg-bg" />
                </View>
              ) : null}
            </View>

            <View className="flex-row flex-wrap items-end gap-x-3 gap-y-1">
              {loading ? (
                <View className="h-12 w-48 rounded-2xl bg-surface-2" />
              ) : (
                <Amount value={formatMoney(left < 0n ? -left : left)} size="md" secret />
              )}
              {!loading ? (
                <View className="mb-1.5">
                  <Chip tone={left < 0n ? 'bad' : used >= 80 ? 'warn' : 'good'}>{left < 0n ? 'over budget' : `${used}% used`}</Chip>
                </View>
              ) : null}
            </View>
            <Text className="-mt-3 font-sans text-sm text-muted">
              {left < 0n ? 'Over' : 'Left'} of {hide ? '••••' : formatMoney(budgetUnits)} this month
            </Text>

            <View className="flex-row gap-3">
              {(
                [
                  ['Money in', monthIn, '/activity', 'request', 'bg-good-soft', 'bg-good', 'text-ink', 'text-muted'],
                  ['Money out', monthOut, '/spends', 'send', 'bg-bad', 'bg-bg', 'text-fun-ink', 'text-fun-ink'],
                ] as const
              ).map(([label, units, href, icon, bg, dot, ink, sub]) => (
                <Pressable
                  key={label}
                  onPress={() => router.push(href)}
                  accessibilityRole="button"
                  accessibilityLabel={`${label} this month, ${money(units)}`}
                  className={`min-h-36 flex-1 justify-between gap-3 rounded-[28px] p-4 active:scale-[0.97] ${bg}`}
                >
                  <View className="flex-row items-start justify-between">
                    <View className={`size-10 items-center justify-center rounded-full ${dot}`}>
                      <Ico name={icon} size={18} className="text-fun-ink" />
                    </View>
                    <View className={`size-9 items-center justify-center rounded-full border ${label === 'Money out' ? 'border-fun-ink' : 'border-line'}`}>
                      <Ico name="send" size={16} className={ink} />
                    </View>
                  </View>
                  <View className="gap-0.5">
                    <Text className={`font-sans text-sm ${sub}`}>{label} · this month</Text>
                    {loading ? (
                      <View className="h-8 w-24 rounded-xl bg-surface-2" />
                    ) : (
                      <Text numberOfLines={1} adjustsFontSizeToFit className={`font-sans-semibold text-2xl tracking-tight ${ink}`} style={{ fontVariant: ['tabular-nums'] }}>
                        {hide ? '••••' : `${label === 'Money in' ? '+' : '−'}${formatMoney(units)}`}
                      </Text>
                    )}
                  </View>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
        <View className="items-center px-5 pt-4">
          <CoinGeckoNote />
        </View>
      </ScrollView>

      <Sheet open={info} onClose={() => setInfo(false)} title="Your monthly budget">
        <Text className="font-sans text-base text-ink">Drag the dot to pick how much you want to spend this month.</Text>
        <Text className="font-sans text-sm text-muted">The red part is what you already sent since the 1st. The stripes are what is left. It is only a guide on this phone: nothing is blocked.</Text>
        <Button kind="secondary" title="Got it" onPress={() => setInfo(false)} />
      </Sheet>
    </View>
  )
}
