import { useQuery } from '@tanstack/react-query'
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { router } from 'expo-router'
import { useState } from 'react'
import { Image, Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useCSSVariable } from 'uniwind'
import { Button, Chip, ErrorText, goBack, Ico, Sheet, type IconName } from '../components/ui'
import { unlock, useAccount } from '../lib/chain/account'
import { shortAddr } from '../lib/chain/names'
import { walletTokens } from '../lib/chain/tokens'
import { price, quote, SOL_MINT, swap, swapError, toBase, TOKENS, usd, type Quote, type Token } from '../lib/market'
import { useMarkets } from '../lib/practice'
import { useRates } from '../lib/rates'

// Swap: any listed Solana token → any other, routed by Jupiter, signed in the wallet app (mainnet, real money).
// Prices/images from CoinGecko (/coins/markets, same query as Practice). Layout: wallet/slippage tiles, light "Pay with"
// card, green "Receive" card, flip button overlapping both, white Swap pill pinned at the bottom.

const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: n < 1 ? 6 : 4 })

function RoundBtn({ icon, label, onPress, className = 'bg-surface-2' }: { icon: IconName; label: string; onPress: () => void; className?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} className={`size-11 items-center justify-center rounded-full active:opacity-70 ${className}`}>
      <Ico name={icon} size={18} />
    </Pressable>
  )
}

export default function Swap() {
  useRates()
  const insets = useSafeAreaInsets()
  const sheetMuted = useCSSVariable('--color-sheet-muted')
  const me = useAccount().profile?.address
  const markets = useMarkets(TOKENS.map((t) => t.cg))
  // Same key as Tokens screen → shared cache.
  const wallet = useQuery({ queryKey: ['walletTokens', me], queryFn: () => walletTokens(me!), enabled: !!me, refetchInterval: 30_000 })
  const [from, setFrom] = useState<Token>(TOKENS[0])
  const [to, setTo] = useState<Token>(TOKENS[1])
  const [amount, setAmount] = useState('')
  const [q, setQ] = useState<Quote | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [sig, setSig] = useState<string | null>(null)
  const [picking, setPicking] = useState<'from' | 'to' | null>(null)
  const [copied, setCopied] = useState(false)

  const coin = (t: Token) => markets.data?.find((c) => c.id === t.cg)
  const units = toBase(amount, from.decimals)
  const out = q ? Number(q.outAmount) / 10 ** to.decimals : 0
  const clear = () => (setQ(null), setErr(null), setSig(null))
  const balance = wallet.data?.mainnet?.find((h) => h.mint === (from.mint === SOL_MINT ? 'SOL' : from.mint))?.amount
  const fromPrice = coin(from)?.current_price
  const toPrice = coin(to)?.current_price
  const impact = q ? Number(q.priceImpactPct) * 100 : null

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
      const { address } = await unlock()
      setSig(await swap(q, address))
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      setQ(null)
      setAmount('')
    } catch (e) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {})
      setErr(swapError(e))
    } finally {
      setBusy(false)
    }
  }

  async function copy() {
    if (!me) return
    await Clipboard.setStringAsync(me)
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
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
        <View className="flex-row gap-2">
          <RoundBtn icon="activity" label="Activity" onPress={() => router.push('/activity')} className="border border-line bg-surface" />
          <RoundBtn icon="explore" label="Trading" onPress={() => router.push('/trading')} className="bg-surface-2" />
        </View>
      </View>

      <ScrollView className="flex-1" contentContainerClassName="gap-2 px-5 pb-6" keyboardShouldPersistTaps="handled">
        {/* Wallet + slippage tiles */}
        <View className="flex-row gap-2">
          <View className="flex-1 justify-between gap-4 rounded-[28px] bg-surface p-4">
            {me ? (
              <Pressable onPress={copy} accessibilityRole="button" accessibilityLabel="Copy wallet address" className="min-h-11 flex-row items-center gap-2 active:opacity-70">
                <Text numberOfLines={1} className="shrink font-mono text-base text-ink">{copied ? 'Copied' : shortAddr(me)}</Text>
                <Ico name={copied ? 'check' : 'copy'} size={16} className="text-muted" />
              </Pressable>
            ) : (
              <Pressable onPress={() => unlock().catch(() => {})} accessibilityRole="button" className="min-h-11 justify-center active:opacity-70">
                <Text className="font-sans-semibold text-base text-ink">Connect wallet</Text>
              </Pressable>
            )}
            <View className="flex-row gap-2">
              <RoundBtn icon="money" label="Wallet tokens" onPress={() => router.push('/tokens')} />
              <RoundBtn icon="add" label="Add money" onPress={() => router.push('/receive')} className="border border-dashed border-muted" />
            </View>
          </View>
          <View className="flex-1 justify-between gap-4 rounded-[28px] bg-surface p-4">
            <Text className="font-sans text-sm text-ink">Slippage</Text>
            <View className="gap-2">
              <Chip tone={impact == null ? 'muted' : impact > 1 ? 'warn' : 'good'} icon="spends">
                {impact == null ? 'Impact —' : `Impact ${impact.toFixed(2)}%`}
              </Chip>
              <Text className="font-display text-2xl text-ink">{`${(q?.slippageBps ?? 100) / 100}% max`}</Text>
            </View>
          </View>
        </View>

        {/* Pay with (light) */}
        <View className="gap-3 rounded-[28px] bg-sheet p-4">
          <View className="flex-row items-center justify-between">
            <Text className="font-sans text-sm text-sheet-ink">Pay with</Text>
            <View className="flex-row items-center gap-1 rounded-full bg-sheet-card px-2.5 py-1">
              <Ico name="circle" size={12} className="text-sheet-ink" />
              <Text className="font-sans-semibold text-xs text-sheet-ink">Solana</Text>
            </View>
          </View>
          <View className="flex-row items-center gap-3">
            {tokenPill(from, 'from', 'text-sheet-ink', 'bg-sheet-surface')}
            <View className="flex-1 flex-row items-baseline justify-end gap-1.5">
              <TextInput
                className="min-w-0 shrink text-right font-display text-4xl text-sheet-ink"
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={String(sheetMuted)}
                value={amount}
                onChangeText={(v) => (setAmount(v.replace(/[^\d.]/g, '')), clear())}
                accessibilityLabel={`Amount in ${from.symbol}`}
              />
              {fromPrice ? <Text className="font-sans text-xs text-sheet-muted">{`~${usd((Number(amount) || 0) * fromPrice)}`}</Text> : null}
            </View>
          </View>
          <View className="flex-row items-center justify-between">
            <Text className="font-sans text-xs text-sheet-muted">{balance != null ? `Balance ${fmt(balance)} ${from.symbol}` : fromPrice ? `1 ${from.symbol} = ${price(fromPrice)}` : ' '}</Text>
            {balance != null ? (
              <Pressable onPress={max} accessibilityRole="button" accessibilityLabel={`Use max ${from.symbol}`} hitSlop={8} className="rounded-full border border-sheet-ink px-3 py-1 active:opacity-70">
                <Text className="font-sans-semibold text-xs text-sheet-ink">MAX</Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* Flip: overlaps both cards */}
        <View className="z-10 -my-7 items-center">
          <Pressable onPress={() => (setFrom(to), setTo(from), clear())} accessibilityRole="button" accessibilityLabel="Flip tokens" className="size-14 items-center justify-center rounded-full border-[6px] border-bg bg-surface active:opacity-80">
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

        {/* Receive (good) */}
        <View className="gap-3 rounded-[28px] bg-good p-4">
          <View className="flex-row items-center justify-between">
            <Text className="font-sans text-sm text-sheet-ink">Receive</Text>
            <View className="flex-row items-center gap-1 rounded-full border border-sheet-ink px-2.5 py-1">
              <Ico name="circle" size={12} className="text-sheet-ink" />
              <Text className="font-sans-semibold text-xs text-sheet-ink">Jupiter</Text>
            </View>
          </View>
          <View className="flex-row items-center gap-3">
            {tokenPill(to, 'to', 'text-sheet-ink', 'bg-sheet-surface')}
            <View className="flex-1 flex-row items-baseline justify-end gap-1.5">
              <Text numberOfLines={1} adjustsFontSizeToFit className="shrink text-right font-display text-4xl text-sheet-ink">{q ? fmt(out) : '—'}</Text>
              {q && toPrice ? <Text className="font-sans text-xs text-sheet-ink">{`~${usd(out * toPrice)}`}</Text> : null}
            </View>
          </View>
          <View className="flex-row items-center justify-between gap-2">
            <Text className="flex-1 font-sans text-xs text-sheet-ink">
              {q ? `At least ${fmt(Number(q.otherAmountThreshold) / 10 ** to.decimals)} ${to.symbol}` : 'Enter an amount and get a price.'}
            </Text>
            <View className="rounded-full border border-sheet-ink px-3 py-1">
              <Text className="font-sans-semibold text-xs text-sheet-ink">BEST PRICE</Text>
            </View>
          </View>
        </View>

        <ErrorText>{err}</ErrorText>
        {sig ? (
          <Pressable onPress={() => Linking.openURL(`https://solscan.io/tx/${sig}`)} accessibilityRole="link" className="min-h-11 justify-center">
            <Chip tone="good" icon="check">Swap confirmed · view</Chip>
          </Pressable>
        ) : null}
        <Text className="pt-2 font-sans text-xs text-warn">Real money on Solana mainnet. Your wallet signs and pays the network fee.</Text>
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
