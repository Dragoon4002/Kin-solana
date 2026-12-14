import { useQuery } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { useEffect, useState, type ReactNode } from 'react'
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native'
import { useCSSVariable } from 'uniwind'
import { useAccount } from '../../lib/chain/account'
import type { Address } from '../../lib/chain/chain'
import { humanError } from '../../lib/chain/errors'
import { FX, getCurrency } from '../../lib/chain/money'
import { nameOf, shortAddr } from '../../lib/chain/names'
import { nowSec, same } from '../../lib/chain/programs'
import { useCurrencySymbol } from '../../lib/ui/useCurrencySymbol'
import { Avatar, Ico, IconTile, Screen, inputClass, type IconName } from '../ui'

// Shared bits for allowance, jars and circles screens (port of web components/programs/kit).

export const useMe = (): Address | undefined => useAccount().profile?.address

export function useName(a?: Address) {
  return useQuery({ queryKey: ['name', a], queryFn: () => nameOf(a!).catch(() => ''), enabled: !!a, staleTime: Infinity }).data
}

/** "@alice", "You", or the short account form when they have no @name. */
export function useWho(a?: Address, me?: Address, you = 'You') {
  const n = useName(a)
  if (!a) return ''
  if (same(a, me)) return you
  return n ? `@${n}` : shortAddr(a)
}

export function WhoAvatar({ a, size = 40 }: { a?: Address; size?: number }) {
  const n = useName(a)
  return <Avatar name={n || '?'} size={size} />
}

/** Seconds clock that re-renders every `ms`. */
export function useNow(ms = 1000) {
  const [t, setT] = useState(nowSec)
  useEffect(() => {
    const i = setInterval(() => setT(nowSec()), ms)
    return () => clearInterval(i)
  }, [ms])
  return t
}

/** Run a money action: busy flag, human error, success haptic. Returns undefined on failure. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function run<T>(fn: () => Promise<T>): Promise<T | undefined> {
    setBusy(true)
    setError('')
    try {
      const r = await fn()
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      return r
    } catch (e) {
      setError(humanError(e))
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run }
}

/** Wide <Screen> whose body pulls to refresh. Children are full-bleed; wrap text in <Pad>. */
export function ListScreen({ title, back, children, footer, refreshing, onRefresh, credit }: {
  title: string; back: string; children: ReactNode; footer?: ReactNode; refreshing: boolean; onRefresh: () => void; credit?: boolean
}) {
  return (
    <Screen scroll={false} wide title={title} back={back} footer={footer} credit={credit}>
      <ScrollView className="flex-1" contentContainerClassName="pb-8 gap-4" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
        {children}
      </ScrollView>
    </Screen>
  )
}

/** Side padding for content inside a wide screen (Bands/Rows are full-bleed, text isn't). */
export const Pad = ({ children, className = '' }: { children: ReactNode; className?: string }) => <View className={`px-5 ${className}`}>{children}</View>

/** Big serif money input with the currency symbol (web MoneyInput). */
export function MoneyInput({ label, value, onChange, hint }: { label: string; value: string; onChange: (v: string) => void; hint?: string }) {
  const symbol = useCurrencySymbol()
  const muted = useCSSVariable('--color-muted')
  const [focus, setFocus] = useState(false)
  return (
    <View className="gap-1.5">
      <Text className="font-sans-medium text-sm text-muted">{label}</Text>
      <View className="justify-center">
        <Text className="absolute left-4 font-display text-3xl text-muted">{symbol}</Text>
        <TextInput
          accessibilityLabel={label}
          className={`${inputClass} h-16 pl-14 font-display text-3xl ${focus ? 'border-brand' : ''}`}
          keyboardType="decimal-pad"
          placeholder="0.00"
          placeholderTextColor={String(muted)}
          value={value}
          onFocus={() => setFocus(true)}
          onBlur={() => setFocus(false)}
          onChangeText={(v) => onChange(v.replace(/[^\d.]/g, ''))}
        />
      </View>
      {hint ? <Text className="font-sans text-xs text-muted">{hint}</Text> : null}
    </View>
  )
}

/** Pill choice, full width, 48dp targets. */
export function Choice<T extends string | number>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <View className="flex-row gap-2">
      {options.map((o) => (
        <Pressable
          key={String(o.value)}
          accessibilityRole="button"
          accessibilityState={{ selected: o.value === value }}
          onPress={() => onChange(o.value)}
          className={`h-12 flex-1 items-center justify-center rounded-full active:scale-95 ${o.value === value ? 'bg-ink' : 'bg-surface-2'}`}
        >
          <Text className={`font-sans-semibold text-sm ${o.value === value ? 'text-bg' : 'text-muted'}`}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  )
}

export function Bar({ value }: { value: number }) {
  const pct = Math.max(0, Math.min(1, value)) * 100
  return (
    <View className="h-1.5 w-full max-w-72 overflow-hidden rounded-full bg-surface-2">
      <View className="h-full rounded-full bg-good" style={{ width: `${pct}%` }} />
    </View>
  )
}

/** Centered empty state with an icon tile. */
export const EmptyState = ({ icon, title, sub }: { icon: IconName; title: string; sub: string }) => (
  <View className="items-center gap-2 py-10">
    <IconTile name={icon} size={64} />
    <Text className="font-sans-semibold text-base text-ink">{title}</Text>
    <Text className="max-w-64 text-center font-sans text-sm text-muted">{sub}</Text>
  </View>
)

export function Loading() {
  const brand = useCSSVariable('--color-brand')
  return <ActivityIndicator className="my-10" size="large" color={String(brand)} />
}

/** Green "done" note (web bg-good-soft pill). */
export const Done = ({ children }: { children: string }) => (
  <View className="flex-row items-center justify-center gap-1.5 rounded-2xl bg-good-soft px-4 py-3">
    <Ico name="check" size={16} className="text-good" />
    <Text className="text-center font-sans-medium text-sm text-good">{children}</Text>
  </View>
)

/** Local money from a float of base units, with 4 extra digits that visibly tick. */
export function localParts(units: number, currency = getCurrency()) {
  const local = (units / 1e6) * (FX[currency] ?? 1)
  const cents = Math.floor(local * 100) / 100
  const main = new Intl.NumberFormat(undefined, { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents)
  const tail = String(Math.floor(local * 1e6) % 10_000).padStart(4, '0')
  return { main, tail }
}

export const dateLabel = (t: number) => new Date(t * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

/** Device-only jar labels (the program doesn't store one). Same `{name, emoji}` shape as web; `emoji` holds an icon key. */
export const JAR_ICONS: [IconName, string][] = [
  ['jars', 'Savings'], ['travel', 'Travel'], ['education', 'Study'], ['gifts', 'Gifts'], ['rent', 'Home'], ['shopping', 'Shopping'], ['other', 'Other'],
]
const jarKey = (id: string) => `kin.jar.${id}`
export const setJarMeta = (id: string, name: string, icon: IconName) => localStorage.setItem(jarKey(id), JSON.stringify({ name, emoji: icon }))
export function jarMeta(id: string): { name: string; icon: IconName } {
  try {
    const m = JSON.parse(localStorage.getItem(jarKey(id)) ?? 'null') as { name?: string; emoji?: string } | null
    const icon = JAR_ICONS.find(([k]) => k === m?.emoji)?.[0] ?? 'jars'
    return { name: m?.name ?? 'Savings jar', icon }
  } catch {
    return { name: 'Savings jar', icon: 'jars' }
  }
}
