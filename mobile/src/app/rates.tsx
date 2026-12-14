import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { useState } from 'react'
import { Image, Pressable, RefreshControl, ScrollView, Share, Text, TextInput, View } from 'react-native'
import { useCSSVariable } from 'uniwind'
import { Amount, Band, Button, Chip, CoinGeckoNote, Empty, ErrorText, Ico, IconTile, inputClass, Row, Screen, Sheet, Tabs } from '../components/ui'
import { useAccount } from '../lib/chain/account'
import { price } from '../lib/market'
import { COINS, useMarkets } from '../lib/practice'
import { getPushToken } from '../lib/push'
import { api } from '../lib/social/contacts'
import { cardLink } from '../lib/links/cardLink'

// Token price alerts: pick a coin, above/below a dollar price → one-shot push (/api/cg/alerts, checked by /api/cg/alerts/check).
// Prices: CoinGecko /coins/markets via our proxy (same query as Practice). Styled like web Me/Receive (Bands, full-bleed Rows, pill Tabs).

type Alert = { id: string; coin: string; above: number | null; below: number | null; at: number; firedAt: number | null }
const IDS = ['bitcoin', 'ethereum', ...COINS]
const DIRS = [['above', 'Above'], ['below', 'Below']] as const

export default function Rates() {
  const [brand, muted] = useCSSVariable(['--color-brand', '--color-muted']) as string[]
  const qc = useQueryClient()
  const { profile } = useAccount()
  const markets = useMarkets(IDS)
  const alerts = useQuery({ queryKey: ['alerts'], queryFn: () => api<{ alerts: Alert[] }>('/api/cg/alerts'), enabled: !!profile })
  const [coin, setCoin] = useState(IDS[0])
  const [picking, setPicking] = useState(false)
  const [dir, setDir] = useState<'above' | 'below'>('above')
  const [level, setLevel] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const coins = markets.data ?? []
  const c = coins.find((x) => x.id === coin)
  const now = c?.current_price
  const name = c?.name ?? coin
  const n = Number(level)
  // Already past the level → it would fire on the next check; ask for a real target instead.
  const already = n > 0 && now != null && (dir === 'above' ? now >= n : now <= n)

  async function create() {
    setErr(null)
    setBusy(true)
    try {
      const expoToken = await getPushToken() // asks for notification permission; null = alert shows in Notifications only
      await api('/api/cg/alerts', 'POST', { coin, [dir]: n, ...(expoToken ? { expoToken } : {}) })
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      setLevel('')
      await qc.invalidateQueries({ queryKey: ['alerts'] })
    } catch {
      setErr("Couldn't save that alert. Try again.")
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: string) {
    try {
      await api(`/api/cg/alerts?id=${encodeURIComponent(id)}`, 'DELETE', {}) // server reads a JSON body on every write
      await qc.invalidateQueries({ queryKey: ['alerts'] })
    } catch {
      setErr("Couldn't remove that alert. Try again.")
    }
  }

  return (
    <Screen credit={false} wide scroll={false} title="Price alerts" back="/inbox" footer={<Button title="Set alert" onPress={create} busy={busy} disabled={!(n > 0) || already} />}>
      {/* Own ScrollView for pull-to-refresh; header stays pinned above it. */}
      <ScrollView
        className="flex-1"
        contentContainerClassName="pb-8 gap-4"
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={markets.isRefetching || alerts.isRefetching}
            onRefresh={() => void Promise.all([markets.refetch(), alerts.refetch()])}
            colors={[brand]}
            tintColor={brand}
          />
        }
      >
        <View className="items-center gap-1 px-5 pb-2">
          <Text className="font-sans text-sm text-muted">{`${name} right now`}</Text>
          {now != null ? <Amount value={price(now)} size="xl" /> : <Text className="font-display text-6xl text-muted">…</Text>}
          {markets.isError ? <Chip tone="warn">{"Couldn't load prices. Pull to try again."}</Chip> : null}
        </View>

        <View>
          <Band>Tell me when</Band>
          <View className="gap-3 px-5 pt-4">
            {/* Dropdown: tap → sheet with every coin and its live price */}
            <Pressable
              onPress={() => setPicking(true)}
              accessibilityRole="button"
              accessibilityLabel={`Token: ${name}. Change`}
              className="h-14 flex-row items-center gap-3 rounded-2xl border border-line bg-surface px-4 active:opacity-70"
            >
              {c?.image ? <Image source={{ uri: c.image }} className="size-7 rounded-full" /> : null}
              <Text numberOfLines={1} className="flex-1 font-sans-semibold text-base text-ink">
                {name} <Text className="font-sans text-sm text-muted">{c?.symbol.toUpperCase()}</Text>
              </Text>
              <View style={{ transform: [{ rotate: '90deg' }] }}>
                <Ico name="chevron" size={16} />
              </View>
            </Pressable>
            <Tabs value={dir} options={DIRS} onChange={setDir} />
            <View className="justify-center">
              <TextInput
                className={`${inputClass} pl-10`}
                keyboardType="decimal-pad"
                value={level}
                onChangeText={(v) => /^\d{0,9}(\.\d{0,8})?$/.test(v) && setLevel(v)}
                placeholder={now != null ? String(now) : '0.00'}
                placeholderTextColor={muted}
                accessibilityLabel="Alert price in dollars"
              />
              <Text pointerEvents="none" className="absolute left-4 font-sans-semibold text-base text-muted">$</Text>
            </View>
            <Text className="font-sans text-sm text-muted">
              {already ? `${name} is already ${dir} that` : `Tell me when ${name} goes ${dir} ${n > 0 ? price(n) : '…'}`}
            </Text>
            <ErrorText>{err}</ErrorText>
          </View>
        </View>

        <View>
          <Band>My alerts</Band>
          {alerts.data?.alerts.length ? (
            alerts.data.alerts.map((a) => {
              const m = coins.find((x) => x.id === a.coin)
              const hit = `${m?.name ?? a.coin} is ${a.above != null ? `above ${price(a.above)}` : `below ${price(a.below ?? 0)}`}`
              const share = () => void Share.share({ message: `${hit} 📈 ${cardLink({ kind: 'alert', title: hit, pay: profile?.name })}` }).catch(() => {})
              return (
                <Row
                  key={a.id}
                  icon={m ? <Image source={{ uri: m.image }} className={`size-10 rounded-full ${a.firedAt ? 'opacity-50' : ''}`} /> : <IconTile name="bell" size={44} tone={a.firedAt ? 'neutral' : 'brand'} />}
                  title={`${m?.name ?? a.coin} ${a.above != null ? `above ${price(a.above)}` : `below ${price(a.below ?? 0)}`}`}
                  sub={a.firedAt ? 'Sent' : 'Watching'}
                  trail={
                    <View className="-mr-2 flex-row">
                      {a.firedAt ? (
                        <Pressable accessibilityRole="button" accessibilityLabel="Share alert" onPress={share} className="size-12 items-center justify-center rounded-full active:bg-surface-2">
                          <Ico name="share" className="text-muted" />
                        </Pressable>
                      ) : null}
                      <Pressable accessibilityRole="button" accessibilityLabel="Remove alert" onPress={() => remove(a.id)} className="size-12 items-center justify-center rounded-full active:bg-surface-2">
                        <Ico name="remove" className="text-muted" />
                      </Pressable>
                    </View>
                  }
                />
              )
            })
          ) : (
            <Empty kinko>{profile ? 'No alerts yet' : 'Open your account to set alerts'}</Empty>
          )}
        </View>

        <View className="px-5">
          <CoinGeckoNote />
        </View>
      </ScrollView>

      <Sheet open={picking} onClose={() => setPicking(false)} title="Pick a token">
        <ScrollView style={{ maxHeight: 420 }}>
          {IDS.map((id) => {
            const m = coins.find((x) => x.id === id)
            return (
              <Pressable
                key={id}
                onPress={() => (setCoin(id), setPicking(false))}
                accessibilityRole="button"
                accessibilityState={{ selected: id === coin }}
                className={`min-h-14 flex-row items-center gap-3 rounded-2xl px-3 ${id === coin ? 'bg-surface-2' : 'active:bg-surface-2'}`}
              >
                {m?.image ? <Image source={{ uri: m.image }} className="size-8 rounded-full" /> : <View className="size-8 rounded-full bg-surface-2" />}
                <View className="min-w-0 flex-1">
                  <Text numberOfLines={1} className="font-sans-semibold text-base text-ink">{m?.name ?? id}</Text>
                  <Text className="font-sans text-xs text-muted">{m?.symbol.toUpperCase() ?? ''}</Text>
                </View>
                <Text className="font-sans text-sm text-ink">{m ? price(m.current_price) : ''}</Text>
              </Pressable>
            )
          })}
        </ScrollView>
      </Sheet>
    </Screen>
  )
}
