import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Image, Pressable, RefreshControl, ScrollView, Share, Text, TextInput, View } from 'react-native'
import { useCSSVariable } from 'uniwind'
import { Amount, Band, Button, Chip, CoinGeckoNote, Empty, ErrorText, Field, Ico, IconTile, inputClass, Row, Screen, Sheet, Tabs } from '../components/ui'
import { useAccount } from '../lib/chain/account'
import { getCurrency } from '../lib/chain/money'
import { price, TOKENS } from '../lib/market'
import { COINS, useMarkets } from '../lib/practice'
import { getPushToken } from '../lib/push'
import { api } from '../lib/social/contacts'
import { cardLink } from '../lib/links/cardLink'
import { useCurrencySymbol } from '../lib/ui/useCurrencySymbol'

// Token price alerts: pick a coin, above/below a dollar price → one-shot push (/api/cg/alerts, checked by /api/cg/alerts/check).
// Prices: CoinGecko /coins/markets via our proxy (same query as Practice). Styled like web Me/Receive (Bands, full-bleed Rows, pill Tabs).
// "Then…": optional send / gift / buy pre-filled when the push is tapped. Kin can't move money unsigned, so the user
// still signs once; the server validates the action (app/src/lib/server/alerts.ts parseAction).

type Action = { kind: 'send' | 'gift' | 'buy'; to?: string; amount: string; currency: string; coin?: string }
type Alert = { id: string; coin: string; above: number | null; below: number | null; at: number; firedAt: number | null; action?: Action | null }
const IDS = ['bitcoin', 'ethereum', ...COINS]
const DIRS = [['above', 'Above'], ['below', 'Below']] as const
type Then = 'none' | Action['kind']
const THEN = [['none', 'Nothing'], ['send', 'Send'], ['gift', 'Gift'], ['buy', 'Buy']] as const
const BUYABLE = new Set<string>(TOKENS.map((t) => t.cg).filter((id) => id !== 'usd-coin')) // what Swap can buy with USDC
const AMOUNT_RE = /^\d{1,9}(\.\d{1,2})?$/
const money = (amount: string, currency: string) =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(amount))
const thenLabel = (a: Action, coinName: string) =>
  a.kind === 'buy' ? `buy ${money(a.amount, a.currency)} of ${coinName}` : `${a.kind} ${a.to} ${money(a.amount, a.currency)}`

export default function Rates() {
  const [brand, muted] = useCSSVariable(['--color-brand', '--color-muted']) as string[]
  const qc = useQueryClient()
  const { profile } = useAccount()
  const markets = useMarkets(IDS)
  const alerts = useQuery({ queryKey: ['alerts'], queryFn: () => api<{ alerts: Alert[] }>('/api/cg/alerts'), enabled: !!profile })
  const v = useLocalSearchParams<{ coin?: string; dir?: 'above' | 'below'; price?: string }>() // voice pre-fill
  const [coin, setCoin] = useState(v.coin && IDS.includes(v.coin) ? v.coin : IDS[0])
  const [picking, setPicking] = useState(false)
  const [dir, setDir] = useState<'above' | 'below'>(v.dir === 'below' ? 'below' : 'above')
  const [level, setLevel] = useState(v.price ?? '')
  const [then, setThen] = useState<Then>('none')
  const [to, setTo] = useState('')
  const [thenAmt, setThenAmt] = useState('')
  const symbol = useCurrencySymbol()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const coins = markets.data ?? []
  const c = coins.find((x) => x.id === coin)
  const now = c?.current_price
  const name = c?.name ?? coin
  const n = Number(level)
  // Already past the level → it would fire on the next check; ask for a real target instead.
  const already = n > 0 && now != null && (dir === 'above' ? now >= n : now <= n)
  const canBuy = BUYABLE.has(coin)
  const act = then === 'buy' && !canBuy ? 'none' : then // switched to a coin Swap doesn't list
  const target = to.trim().length >= 32 ? to.trim() : to.trim().toLowerCase() // account (case-sensitive) or @name
  const action: Action | null =
    act === 'none' ? null : { kind: act, amount: thenAmt, currency: getCurrency(), ...(act === 'buy' ? { coin } : { to: target.startsWith('@') || target.length >= 32 ? target : `@${target}` }) }
  const actionOk = !action || (AMOUNT_RE.test(thenAmt) && Number(thenAmt) > 0 && (act === 'buy' || target.replace(/^@/, '').length >= 3))

  async function create() {
    setErr(null)
    setBusy(true)
    try {
      const expoToken = await getPushToken() // asks for notification permission; null = alert shows in Notifications only
      await api('/api/cg/alerts', 'POST', { coin, [dir]: n, ...(expoToken ? { expoToken } : {}), ...(action ? { action } : {}) })
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      setLevel('')
      setThen('none')
      setTo('')
      setThenAmt('')
      await qc.invalidateQueries({ queryKey: ['alerts'] })
    } catch {
      setErr(action ? "Couldn't save that alert. Check the name and amount, then try again." : "Couldn't save that alert. Try again.")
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
    <Screen credit={false} wide scroll={false} title="Price alerts" back="/inbox" footer={<Button title="Set alert" onPress={create} busy={busy} disabled={!(n > 0) || already || !actionOk} />}>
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
            <Text className="pt-2 font-sans-medium text-sm text-muted">Then…</Text>
            <Tabs value={act} options={canBuy ? THEN : THEN.filter(([k]) => k !== 'buy')} onChange={setThen} />
            {act === 'send' || act === 'gift' ? (
              <Field label="To" value={to} onChangeText={setTo} autoCapitalize="none" autoCorrect={false}
                placeholder={act === 'send' ? '@name or account' : '@name'} accessibilityLabel="Who gets it" />
            ) : null}
            {action ? (
              <>
                <Field label={`Amount (${symbol})`} value={thenAmt} keyboardType="decimal-pad" placeholder="0.00"
                  onChangeText={(v) => /^\d{0,9}(\.\d{0,2})?$/.test(v) && setThenAmt(v)} accessibilityLabel={`Amount in ${symbol}`} />
                <Text className="font-sans text-sm text-muted">
                  {actionOk ? `Tap the alert to ${thenLabel(action, name)}. You confirm in your wallet.` : 'Add who and how much.'}
                </Text>
              </>
            ) : null}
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
                  sub={`${a.firedAt ? 'Sent' : 'Watching'}${a.action ? ` · then ${thenLabel(a.action, m?.name ?? a.coin)}` : ''}`}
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
