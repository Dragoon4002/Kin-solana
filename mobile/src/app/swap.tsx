import { useQuery } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Image, Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useCSSVariable } from 'uniwind'
import { GLASS_SHADOW, GlassRing } from '../components/core/Glass'
import { Button, Chip, ErrorText, goBack, Ico, Sheet } from '../components/ui'
import { useAccount } from '../lib/chain/account'
import { fromLocal, toDollars } from '../lib/chain/money'
import { walletTokens } from '../lib/chain/tokens'
import { localAmount } from '../lib/links/payLink'
import { price, quote, SOL_MINT, swap, swapError, toBase, TOKENS, usd, type Quote, type Token } from '../lib/market'
import { useMarkets } from '../lib/practice'
import { useRates } from '../lib/rates'

// Swap: any listed Solana token → any other, routed by Jupiter, signed in the wallet app (mainnet, real money).
// Prices/images from CoinGecko (/coins/markets, same query as Practice). Layout: dark glass "Pay with" and
// "Receive" cards, flip button overlapping both, white Swap pill pinned at the bottom.
// Price-alert push: /swap?buy=<coingecko id>&amount=<local>&cur= → pay with USDC, receive that token, amount pre-filled.

const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: n < 1 ? 6 : 4 })

export default function Swap() {
  useRates()
  const insets = useSafeAreaInsets()
  const muted = useCSSVariable('--color-muted')
  const me = useAccount().profile?.address
  const markets = useMarkets(TOKENS.map((t) => t.cg))
  // Same key as Tokens screen → shared cache.
  const wallet = useQuery({ queryKey: ['walletTokens', me], queryFn: () => walletTokens(me!), enabled: !!me, refetchInterval: 30_000 })
  const params = useLocalSearchParams<{ buy?: string; amount?: string; cur?: string }>()
  const buy = TOKENS.find((t) => t.cg === params.buy && t.cg !== 'usd-coin')
  const [from, setFrom] = useState<Token>(buy ? TOKENS[1] : TOKENS[0])
  const [to, setTo] = useState<Token>(buy ?? TOKENS[1])
  const [amount, setAmount] = useState(() => {
    const a = buy ? localAmount(params.amount, params.cur) : ''
    return Number(a) > 0 ? toDollars(fromLocal(a)).toFixed(2) : '' // local money → USDC (1 USDC = 1 dollar)
  })
  const [q, setQ] = useState<Quote | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [sig, setSig] = useState<string | null>(null)
  const [picking, setPicking] = useState<'from' | 'to' | null>(null)

  const coin = (t: Token) => markets.data?.find((c) => c.id === t.cg)
  const units = toBase(amount, from.decimals)
  const out = q ? Number(q.outAmount) / 10 ** to.decimals : 0
  const clear = () => (setQ(null), setErr(null), setSig(null))
  const balance = wallet.data?.mainnet?.find((h) => h.mint === (from.mint === SOL_MINT ? 'SOL' : from.mint))?.amount
  const fromPrice = coin(from)?.current_price
  const toPrice = coin(to)?.current_price

  async function getQuote() {
    clear()
    setBusy(true)
    try {
      setQ(await quote(from.mint, to.mint, units))
    } catch {
      setErr("Couldn't get a price for that amount. Try a different size.")
    } finally {
      setBusy(false)
    }
  }

  async function run() {
    if (!q) return
    setErr(null)
    setBusy(true)
    try {
      if (!me) throw new Error('not-connected')
      if (balance != null && Number(amount) > balance) throw new Error('insufficient') // checked before the wallet opens
      setSig(await swap(q, me))
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      setQ(null)
      setAmount('')
    } catch (e) {
      console.warn('swap failed', e) // shows in `adb logcat` (ReactNativeJS) for support
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {})
      setErr(swapError(e))
    } finally {
      setBusy(false)
    }
  }


  function max() {
    if (balance == null) return
    // ponytail: keep 0.01 SOL back for the network fee; exact fee unknown until Jupiter builds the tx.
    const v = from.mint === SOL_MINT ? Math.max(0, balance - 0.01) : balance
    setAmount(String(Number(v.toFixed(from.decimals))))
    clear()
  }

  const logo = (t: Token, ring: string) => {
    const img = coin(t)?.image
    return <View className={`size-11 items-center justify-center overflow-hidden rounded-full ${ring}`}>{img ? <Image source={{ uri: img }} className="size-8 rounded-full" /> : null}</View>
  }
  const tokenPill = (t: Token, side: 'from' | 'to', ink: string, ring: string) => (
    <Pressable onPress={() => setPicking(side)} accessibilityRole="button" accessibilityLabel={`${side === 'from' ? 'Pay with' : 'Receive'} ${t.symbol}, change token`} className="min-h-11 flex-row items-center gap-2 active:opacity-70">
      {logo(t, ring)}
      <Text className={`font-sans-semibold text-base ${ink}`}>{t.symbol}</Text>
      <View style={{ transform: [{ rotate: '90deg' }] }}>
        <Ico name="chevron" size={14} className={ink} />
      </View>
    </Pressable>
  )

  return (
    <View className="flex-1 bg-bg" style={{ paddingTop: Math.max(16, insets.top + 8) }}>
      {/* Top bar */}
      <View className="flex-row items-center justify-between px-5 pb-4">
        <Pressable onPress={() => goBack('/explore')} accessibilityRole="button" accessibilityLabel="Back" className="h-11 w-16 items-center justify-center rounded-full bg-brand active:opacity-80">
          <View style={{ transform: [{ rotate: '180deg' }] }}>
            <Ico name="chevron" size={22} className="text-brand-ink" />
          </View>
        </Pressable>
        <View className="flex-row items-center gap-1.5 rounded-full bg-warn-soft px-3 py-2">
          <View className="size-2 rounded-full bg-warn" />
          <Text className="font-sans-semibold text-xs text-warn">Mainnet only · real money</Text>
        </View>
      </View>

      <ScrollView className="flex-1" contentContainerClassName="gap-2 px-5 pb-6" keyboardShouldPersistTaps="handled">
        {/* Pay with: dark glass card */}
        <View className="gap-3 rounded-[28px] p-4" style={GLASS_SHADOW}>
          <GlassRing radius={28} glass solid notch="bottom" />
          <View className="flex-row items-center justify-between">
            <Text className="font-sans text-sm text-ink">Pay with</Text>
            <View className="flex-row items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1">
              <Ico name="circle" size={12} className="text-ink" />
              <Text className="font-sans-semibold text-xs text-ink">Solana</Text>
            </View>
          </View>
          <View className="flex-row items-center gap-3">
            {tokenPill(from, 'from', 'text-ink', 'bg-surface-2')}
            <View className="flex-1 flex-row items-baseline justify-end gap-1.5">
              <TextInput
                className="min-w-0 shrink text-right font-display text-4xl text-ink"
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={String(muted)}
                value={amount}
                onChangeText={(v) => (setAmount(v.replace(/[^\d.]/g, '')), clear())}
                accessibilityLabel={`Amount in ${from.symbol}`}
              />
              {fromPrice ? <Text className="font-sans text-xs text-muted">{`~${usd((Number(amount) || 0) * fromPrice)}`}</Text> : null}
            </View>
          </View>
          <View className="flex-row items-center justify-between">
            <Text className="font-sans text-xs text-muted">{balance != null ? `Balance ${fmt(balance)} ${from.symbol}` : fromPrice ? `1 ${from.symbol} = ${price(fromPrice)}` : ' '}</Text>
            {balance != null ? (
              <Pressable onPress={max} accessibilityRole="button" accessibilityLabel={`Use max ${from.symbol}`} hitSlop={8} className="rounded-full border border-ink px-3 py-1 active:opacity-70">
                <Text className="font-sans-semibold text-xs text-ink">MAX</Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* Flip: sits in the cards' notches (gap-2 + -my-7 → centre NOTCH.off below/above each card edge) */}
        <View className="z-10 -my-7 items-center">
          <Pressable onPress={() => (setFrom(to), setTo(from), clear())} accessibilityRole="button" accessibilityLabel="Flip tokens" className="size-14 items-center justify-center rounded-full bg-surface active:opacity-80" style={GLASS_SHADOW}>
            <GlassRing radius={28} glass />
            <View className="flex-row">
              <View style={{ transform: [{ rotate: '90deg' }] }}>
                <Ico name="chevron" size={16} />
              </View>
              <View style={{ transform: [{ rotate: '-90deg' }] }}>
                <Ico name="chevron" size={16} />
              </View>
            </View>
          </Pressable>
        </View>

        {/* Receive: dark glass card */}
        <View className="gap-3 rounded-[28px] p-4" style={GLASS_SHADOW}>
          <GlassRing radius={28} glass solid notch="top" />
          <View className="flex-row items-center justify-between">
            <Text className="font-sans text-sm text-ink">Receive</Text>
            <View className="flex-row items-center gap-1 rounded-full border border-ink px-2.5 py-1">
              <Ico name="circle" size={12} className="text-ink" />
              <Text className="font-sans-semibold text-xs text-ink">Jupiter</Text>
            </View>
          </View>
          <View className="flex-row items-center gap-3">
            {tokenPill(to, 'to', 'text-ink', 'bg-surface-2')}
            <View className="flex-1 flex-row items-baseline justify-end gap-1.5">
              <Text numberOfLines={1} adjustsFontSizeToFit className="shrink text-right font-display text-4xl text-ink">{q ? fmt(out) : '—'}</Text>
              {q && toPrice ? <Text className="font-sans text-xs text-ink">{`~${usd(out * toPrice)}`}</Text> : null}
            </View>
          </View>
          <View className="flex-row items-center justify-between gap-2">
            <Text className="flex-1 font-sans text-xs text-ink">
              {q ? `At least ${fmt(Number(q.otherAmountThreshold) / 10 ** to.decimals)} ${to.symbol}` : 'Enter an amount and get a price.'}
            </Text>
            <View className="rounded-full border border-ink px-3 py-1">
              <Text className="font-sans-semibold text-xs text-ink">BEST PRICE</Text>
            </View>
          </View>
        </View>

        <ErrorText>{err}</ErrorText>
        {sig ? (
          <Pressable onPress={() => Linking.openURL(`https://solscan.io/tx/${sig}`)} accessibilityRole="link" className="min-h-11 justify-center">
            <Chip tone="good" icon="check">Swap confirmed · view</Chip>
          </Pressable>
        ) : null}
        <Text className="pt-2 font-sans text-xs text-warn">Swap runs on Solana mainnet, not devnet: it uses real tokens in your wallet, which signs on mainnet and pays the network fee.</Text>
        <Text className="font-sans text-xs text-muted">Routed by Jupiter. Prices: Data by CoinGecko, refresh every minute.</Text>
      </ScrollView>

      <View className="px-5 pt-3" style={{ paddingBottom: Math.max(20, insets.bottom + 16) }}>
        {q ? <Button title="Swap" busy={busy} onPress={run} /> : <Button title="Get price" busy={busy} disabled={units <= 0n} onPress={getQuote} />}
      </View>

      <Sheet open={!!picking} onClose={() => setPicking(null)} title={picking === 'to' ? 'Receive' : 'Pay with'}>
        <ScrollView style={{ maxHeight: 420 }}>
          {TOKENS.filter((t) => t.mint !== (picking === 'to' ? from : to).mint).map((t) => {
            const c = coin(t)
            const on = t.mint === (picking === 'to' ? to : from).mint
            return (
              <Pressable
                key={t.mint}
                onPress={() => ((picking === 'to' ? setTo : setFrom)(t), setPicking(null), clear())}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                className={`min-h-14 flex-row items-center gap-3 rounded-2xl px-3 active:bg-surface-2 ${on ? 'bg-surface-2' : ''}`}
              >
                {logo(t, 'bg-surface-2')}
                <View className="flex-1">
                  <Text className="font-sans-semibold text-base text-ink">{t.symbol}</Text>
                  {c ? <Text className="font-sans text-xs text-muted">{c.name}</Text> : null}
                </View>
                {c ? <Text className="font-sans text-sm text-ink">{price(c.current_price)}</Text> : null}
              </Pressable>
            )
          })}
        </ScrollView>
      </Sheet>
    </View>
  )
}
