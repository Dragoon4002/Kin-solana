import { useQuery } from '@tanstack/react-query'
import { router, useIsFocused, type Href } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useState } from 'react'
import { Animated, Pressable, ScrollView, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ActivityFeed } from '../../components/activity/ActivityFeed'
import { GLASS_SHADOW, GlassRing } from '../../components/core/Glass'
import { useExpand, type Seg } from '../../components/home/HomeDrawer'
import { Voice } from '../../components/home/Voice'
import { PeopleBook } from '../../components/people/PeopleBook'
import { Amount, Ico, OnSheet, type IconName } from '../../components/ui'
import { useAccount } from '../../lib/chain/account'
import { getBalance } from '../../lib/chain/activity'
import { formatMoney, getCurrency } from '../../lib/chain/money'
import { useRates } from '../../lib/rates'
import { listInbox } from '../../lib/social/inbox'
import { useCurrencySymbol } from '../../lib/ui/useCurrencySymbol'

// Home cards: Explore (everything), Kin (you: name, wallet, settings), Trade (all trading screens).
const SHORTCUTS: [string, string, Href, IconName][] = [
  ['Explore', 'Everything', '/explore', 'explore'],
  ['Kin', 'You', '/me', 'kinko'],
  ['Practice', 'Paper trading', '/trading', 'dollar'],
]

const ACTIONS: [string, Href, IconName][] = [
  ['Send', '/send', 'send'],
  ['Receive', '/receive', 'request'],
  ['Swap', '/swap', 'circle'],
]

// web .sheet box-shadow: 0 -8px 24px -12px rgb(0 0 0 / 0.5)
const SHADOW = {
  elevation: 8,
  shadowColor: '#000',
  shadowOpacity: 0.5,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: -8 },
}

export default function Home() {
  const { profile, canRead } = useAccount()
  const me = profile?.address
  const insets = useSafeAreaInsets()
  const focused = useIsFocused() // Home stays mounted under pushed screens; its StatusBar must not leak
  const symbol = useCurrencySymbol()
  useRates() // live CoinGecko FX for formatMoney
  const [seg, setSeg] = useState<Seg>('activity')
  const x = useExpand()

  // Live balance (6 s poll); react-query keeps the last good value on later misses.
  const balance = useQuery({
    queryKey: ['balance', me],
    queryFn: () => getBalance(me!),
    enabled: !!me,
    refetchInterval: 6000,
  })
  const inbox = useQuery({ queryKey: ['inbox', me], queryFn: listInbox, enabled: canRead, refetchInterval: 30_000 })
  const unread = inbox.data?.unread ?? 0

  return (
    // LOCKED (docs/UI-LOCKS.md #1): card and slot are equal flex: 1 + minHeight: 0 items; only the sheet's height animates.
    <View className="flex-1 gap-4 bg-bg" onLayout={x.onBox}>
      {/* top of Home is the light card (light mode) → dark status icons; root layout's `inverted` suits headed screens */}
      {focused ? <StatusBar style={x.open ? 'light' : 'dark'} /> : null}
      <OnSheet
        className="flex-1 overflow-hidden"
        style={{ minHeight: 0, borderBottomLeftRadius: 36, borderBottomRightRadius: 36, ...SHADOW }}
      >
        {/* ponytail: card content scrolls inside the fixed card on short phones (web just clips) */}
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerClassName="grow px-5 pb-4"
          contentContainerStyle={{ paddingTop: Math.max(16, insets.top) }}
        >
          <View className="h-11 flex-row items-center gap-2">
            <Text numberOfLines={1} className="flex-1 font-sans-bold text-xl italic tracking-tight text-ink">
              Kin
            </Text>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={unread ? `Notifications, ${unread} new` : 'Notifications'}
              onPress={() => router.push('/inbox')}
              className="size-11 items-center justify-center rounded-full bg-surface-2 active:scale-95"
            >
              <Ico name="bell" size={22} className="text-ink" />
              {unread ? (
                <View className="absolute right-1.5 top-1.5 min-w-4 items-center rounded-full bg-brand px-1">
                  <Text className="font-sans-bold text-[10px] text-brand-ink">{unread > 9 ? '9+' : unread}</Text>
                </View>
              ) : null}
            </Pressable>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel="Wallet and settings"
              onPress={() => router.push('/me')}
              className="size-11 items-center justify-center rounded-full bg-surface-2 active:scale-95"
            >
              <Ico name="money" size={22} className="text-ink" />
            </Pressable>
          </View>

          <View className="min-h-11 flex-row items-center justify-between gap-3">
            <Text numberOfLines={1} className="min-w-0 shrink font-sans text-base text-muted">
              Balance{profile?.name ? ` · ${profile.name}` : ''}
            </Text>
            {balance.data === 0n ? (
              <Pressable
                onPress={() => router.push('/test-money')}
                accessibilityRole="button"
                className="h-10 shrink-0 flex-row items-center gap-1.5 rounded-full bg-brand px-4 active:scale-95"
                hitSlop={4}
              >
                <Ico name="add" size={16} className="text-brand-ink" />
                <Text className="font-sans-semibold text-sm text-brand-ink">Add money</Text>
              </Pressable>
            ) : null}
          </View>

          {/* tap the balance → every token this wallet holds (devnet + mainnet) */}
          <Pressable
            onPress={() => router.push('/tokens')}
            accessibilityRole="button"
            accessibilityLabel="See all your tokens"
            accessibilityLiveRegion="polite"
            className="mt-2 min-h-16 flex-row items-start gap-1.5 active:opacity-70"
          >
            {balance.data === undefined && balance.isError ? (
              <Pressable
                onPress={() => balance.refetch()}
                accessibilityRole="button"
                className="min-h-11 justify-center active:opacity-70"
              >
                <Text className="font-sans-semibold text-sm text-muted">Couldn&apos;t load. Try again.</Text>
              </Pressable>
            ) : (
              <>
                <Text className="mt-1.5 font-sans-medium text-xl text-muted">{symbol}</Text>
                {/* 0.00 until the first fetch lands */}
                <Amount
                  value={formatMoney(balance.data ?? 0n)
                    .replace(symbol, '')
                    .trim()}
                  size="lg"
                  secret
                />
              </>
            )}
          </Pressable>
          <View className="gap-0.5">
            {getCurrency() !== 'USD' ? (
              <Text className="font-sans text-xs text-muted">Today: 1 dollar = {formatMoney(1_000_000n)} · Data by CoinGecko</Text>
            ) : null}
          </View>
          <View className="mt-auto gap-2" style={{ paddingTop: 8 }}>
            <View className="flex-row gap-2">
              {SHORTCUTS.map(([name, sub, href, icon]) => (
                <Pressable
                  key={name}
                  onPress={() => router.push(href)}
                  accessibilityRole="button"
                  className="min-w-0 flex-1 gap-2 rounded-2xl bg-surface-2 p-3 active:scale-95"
                >
                  <GlassRing radius={16} />
                  <View className="size-8 items-center justify-center rounded-xl bg-surface">
                    <Ico name={icon} size={17} className="text-brand" />
                  </View>
                  <View>
                    <Text numberOfLines={1} className="font-sans-semibold text-sm text-ink">
                      {name}
                    </Text>
                    <Text numberOfLines={1} className="font-sans text-xs text-muted">
                      {href === '/me' && profile?.name ? `@${profile.name}` : sub}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </View>
            <Voice />
          </View>
        </ScrollView>
      </OnSheet>

      <View className="flex-row gap-2.5 px-5 py-4">
        {ACTIONS.map(([name, href, icon]) => (
          <Pressable
            key={name}
            onPress={() => router.push(href)}
            accessibilityRole="button"
            className="h-12 flex-1 flex-row items-center justify-center gap-2 rounded-full active:scale-95"
            style={GLASS_SHADOW}
          >
            <GlassRing radius={24} glass />
            <Ico name={icon} size={18} />
            <Text className="font-sans-semibold text-sm text-ink">{name}</Text>
          </Pressable>
        ))}
      </View>

      {/* Slot holds the sheet's place (= balance card height). The sheet is absolute inside it, so pulling it up overlays. */}
      <View className="flex-1" style={{ minHeight: 0 }} onLayout={x.onSlot}>
        <Animated.View
          // Plain style: className isn't applied to Animated.View.
          style={[
            {
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              zIndex: 10,
              overflow: 'hidden',
              borderTopLeftRadius: 36,
              borderTopRightRadius: 36,
            },
            {
              height: x.height,
              paddingTop: x.p.interpolate({
                inputRange: [0, 1],
                outputRange: [0, Math.max(0, insets.top - x.gap)],
                extrapolate: 'clamp',
              }),
            },
            SHADOW,
          ]}
        >
          <OnSheet className="flex-1">
            {/* drag the header up/down (or tap the handle) to open/close; full Activity and People live inside */}
            <View {...x.grab}>
              <Pressable
                onPress={() => x.to(x.open ? 0 : 1)}
                accessibilityRole="button"
                accessibilityLabel={x.open ? 'Collapse' : 'Expand'}
                className="h-9 items-center justify-center"
              >
                <View className="h-1 w-10 rounded-full bg-line" />
              </Pressable>
              <View className="flex-row items-center justify-between px-5">
                <View accessibilityRole="tablist" className="flex-row gap-2">
                  {(['activity', 'people'] as const).map((s) => (
                    <Pressable
                      key={s}
                      onPress={() => setSeg(s)}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: seg === s }}
                      className={`h-9 justify-center rounded-full px-4 ${seg === s ? 'bg-ink' : 'bg-surface-2'}`}
                    >
                      <Text className={`font-sans-semibold text-sm ${seg === s ? 'text-bg' : 'text-muted'}`}>
                        {s === 'activity' ? 'Activity' : 'People'}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {x.open || seg === 'activity' ? (
                  <Pressable
                    onPress={() => x.to(x.open ? 0 : 1)}
                    accessibilityRole="button"
                    className="h-8 flex-row items-center gap-1 rounded-full bg-surface-2 px-3 active:scale-95"
                  >
                    <Text className="font-sans-semibold text-sm text-ink">{x.open ? 'Close' : 'View all'}</Text>
                    <View style={{ transform: [{ rotate: x.open ? '90deg' : '-90deg' }] }}>
                      <Ico name="chevron" size={14} />
                    </View>
                  </Pressable>
                ) : null}
              </View>
            </View>
            {/* Always mounted: opening grows the drawer-only parts (Moments/filters, Messages/search) in, never swaps the list. */}
            <View className="mt-2 flex-1" style={{ paddingBottom: insets.bottom }}>
              {seg === 'activity' ? <ActivityFeed reveal={x.p} live={x.open} /> : <PeopleBook reveal={x.p} compact={!x.open} />}
            </View>
          </OnSheet>
        </Animated.View>
      </View>
    </View>
  )
}
