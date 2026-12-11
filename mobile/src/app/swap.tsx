import * as Haptics from 'expo-haptics'
import { useState } from 'react'
import { Image, Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { useCSSVariable } from 'uniwind'
import { Button, Chip, CoinGeckoNote, ErrorText, Ico, inputClass, Screen } from '../components/ui'
import { unlock } from '../lib/chain/account'
import { price, quote, swap, swapError, toBase, TOKENS, usd, type Quote, type Token } from '../lib/market'
import { useMarkets } from '../lib/practice'
import { useRates } from '../lib/rates'

// Swap: any listed Solana token → any other, routed by Jupiter, signed in the wallet app (mainnet, real money).
// Prices/images from CoinGecko (/coins/markets, same query as Practice).

export default function Swap() {
  useRates()
  const muted = useCSSVariable('--color-muted')
  const markets = useMarkets(TOKENS.map((t) => t.cg))
  const [from, setFrom] = useState<Token>(TOKENS[0])
  const [to, setTo] = useState<Token>(TOKENS[1])
  const [amount, setAmount] = useState('')
  const [q, setQ] = useState<Quote | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [sig, setSig] = useState<string | null>(null)

  const coin = (t: Token) => markets.data?.find((c) => c.id === t.cg)
  const units = toBase(amount, from.decimals)
  const out = q ? Number(q.outAmount) / 10 ** to.decimals : 0
  const clear = () => (setQ(null), setErr(null), setSig(null))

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

  const picker = (value: Token, other: Token, set: (t: Token) => void) => (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
      {TOKENS.filter((t) => t.mint !== other.mint).map((t) => {
        const on = t.mint === value.mint
        const img = coin(t)?.image
        return (
          <Pressable key={t.mint} onPress={() => (set(t), clear())} accessibilityRole="radio" accessibilityState={{ selected: on }} className={`h-10 flex-row items-center gap-2 rounded-full px-3 ${on ? 'bg-brand-soft' : 'bg-surface'}`}>
            {img ? <Image source={{ uri: img }} className="size-5 rounded-full" /> : null}
            <Text className={`font-sans-semibold text-sm ${on ? 'text-brand' : 'text-muted'}`}>{t.symbol}</Text>
          </Pressable>
        )
      })}
    </ScrollView>
  )

  const fromPrice = coin(from)?.current_price
  return (
    <Screen
      title="Swap"
      back="/explore"
      footer={q ? <Button title={`Swap ${from.symbol} → ${to.symbol}`} busy={busy} onPress={run} /> : <Button kind="soft" title="Get price" busy={busy} disabled={units <= 0n} onPress={getQuote} />}
    >
      <View className="rounded-2xl bg-warn-soft p-3">
        <Text className="font-sans text-sm text-warn">Real money on Solana mainnet. Your wallet signs and pays the network fee.</Text>
      </View>

      <Text className="font-sans-semibold text-xs uppercase tracking-widest text-muted">You pay</Text>
      {picker(from, to, setFrom)}
      <TextInput
        className={`${inputClass} h-16 font-display text-3xl`}
        keyboardType="decimal-pad"
        placeholder={`0 ${from.symbol}`}
        placeholderTextColor={String(muted)}
        value={amount}
        onChangeText={(v) => (setAmount(v.replace(/[^\d.]/g, '')), clear())}
        accessibilityLabel={`Amount in ${from.symbol}`}
      />
      {fromPrice && Number(amount) > 0 ? <Text className="font-sans text-xs text-muted">{`≈ ${usd(Number(amount) * fromPrice)} · 1 ${from.symbol} = ${price(fromPrice)}`}</Text> : null}

      <Pressable onPress={() => (setFrom(to), setTo(from), clear())} accessibilityRole="button" accessibilityLabel="Flip" className="size-11 items-center justify-center self-center rounded-full bg-surface-2">
        <View style={{ transform: [{ rotate: '90deg' }] }}>
          <Ico name="chevron" size={20} />
        </View>
      </Pressable>

      <Text className="font-sans-semibold text-xs uppercase tracking-widest text-muted">You get</Text>
      {picker(to, from, setTo)}
      <View className="gap-1 rounded-2xl bg-surface p-4">
        <Text className="font-display text-3xl text-ink">{q ? `${out.toPrecision(6)} ${to.symbol}` : `— ${to.symbol}`}</Text>
        {q ? (
          <Text className="font-sans text-sm text-muted">
            {`At least ${(Number(q.otherAmountThreshold) / 10 ** to.decimals).toPrecision(6)} · price impact ${(Number(q.priceImpactPct) * 100).toFixed(2)}%`}
          </Text>
        ) : (
          <Text className="font-sans text-sm text-muted">Enter an amount and get a price.</Text>
        )}
      </View>

      <ErrorText>{err}</ErrorText>
      {sig ? (
        <Pressable onPress={() => Linking.openURL(`https://solscan.io/tx/${sig}`)}>
          <Chip tone="good" icon="check">Swap confirmed · view</Chip>
        </Pressable>
      ) : null}
      <Text className="font-sans text-xs text-muted">Routed by Jupiter. Prices refresh every minute.</Text>
      <CoinGeckoNote />
    </Screen>
  )
}
