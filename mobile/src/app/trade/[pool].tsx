import { useQuery } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Alert, Image, Linking, Pressable, Text, TextInput, View } from 'react-native'
import { useCSSVariable } from 'uniwind'
import { Loading } from '../../components/programs/kit'
import { Candles } from '../../components/trade/Chart'
import { unlock } from '../../lib/chain/account'
import { Band, Button, Chip, CoinGeckoNote, ErrorText, GeckoTerminalNote, inputClass, Row, SafeLabel, Screen, Tabs } from '../../components/ui'
import {
  cgData, compact, mintOf, pct, price, quote, safety, SOL_MINT, swap, swapError, toBase, tokenFor, tokenInfo, USDC_MAIN, usd, verdict,
  type Ohlcv, type PoolOne, type Quote, type Trade,
} from '../../lib/market'
import { useRates } from '../../lib/rates'

const SOL = 'onchain/networks/solana'
// [label, timeframe, aggregate]
const FRAMES = [['15m', 'minute', 15], ['1h', 'hour', 1], ['4h', 'hour', 4], ['1D', 'day', 1]] as const
type Frame = (typeof FRAMES)[number][0]
const SIDES = [['buy', 'Buy'], ['sell', 'Sell']] as const
// What you pay with (buy) / get back (sell).
const CASH = { SOL: { mint: SOL_MINT, decimals: 9 }, USDC: { mint: USDC_MAIN, decimals: 6 } } as const
type Cash = keyof typeof CASH
const ago = (iso: string) => {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000)
  return s < 60 ? `${Math.floor(s)}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h`
}

export default function PoolScreen() {
  useRates()
  const { pool } = useLocalSearchParams<{ pool: string }>()
  const [frame, setFrame] = useState<Frame>('1h')
  const p = useQuery({ queryKey: ['trade-pool', pool], queryFn: () => cgData<PoolOne>(`${SOL}/pools/${pool}?include=base_token,quote_token`), refetchInterval: 30_000 })
  const [, tf, agg] = FRAMES.find((f) => f[0] === frame)!
  const candles = useQuery({
    queryKey: ['trade-ohlcv', pool, frame],
    queryFn: () => cgData<Ohlcv>(`${SOL}/pools/${pool}/ohlcv/${tf}?aggregate=${agg}&limit=80&currency=usd`),
    refetchInterval: 60_000,
  })
  const trades = useQuery({ queryKey: ['trade-trades', pool], queryFn: () => cgData<{ data: Trade[] }>(`${SOL}/pools/${pool}/trades`), refetchInterval: 15_000 })
  const base = p.data ? tokenFor(p.data, p.data.data.relationships.base_token) : undefined
  const mint = p.data ? mintOf(p.data.data.relationships.base_token.data) : undefined
  const info = useQuery({ ...tokenInfo(mint ?? ''), enabled: !!mint })

  if (!p.data) return <Screen credit={false} title="Trade" back="/trade">{p.isError ? <ErrorText>{"Couldn't load this pool."}</ErrorText> : <Loading />}</Screen>

  const a = p.data.data.attributes
  const ch = Number(a.price_change_percentage.h24)
  const tx = a.transactions.h24
  const safe = info.data ? safety(info.data.data.attributes) : null
  const sym = base?.attributes.symbol ?? a.name.split(' / ')[0]

  return (
    <Screen credit={false} title={a.name} back="/trade">
      <View className="flex-row items-center gap-3">
        {base?.attributes.image_url ? <Image source={{ uri: base.attributes.image_url }} className="size-10 rounded-full" /> : null}
        <View className="flex-1">
          <Text className="font-display text-4xl text-ink">{price(a.base_token_price_usd)}</Text>
          <Text className="font-sans text-xs text-muted">{`${usd(Number(a.base_token_price_usd))} in your money`}</Text>
        </View>
        <Chip tone={ch >= 0 ? 'good' : 'bad'}>{`${pct(ch)} 24h`}</Chip>
      </View>

      <Tabs value={frame} options={FRAMES.map(([v]) => [v, v] as const)} onChange={setFrame} />
      {candles.data ? (
        <Candles rows={candles.data.data.attributes.ohlcv_list} fmt={price} />
      ) : (
        <View className="h-[220px] items-center justify-center">{candles.isError ? <ErrorText>Chart unavailable.</ErrorText> : <Loading />}</View>
      )}

      <View className="flex-row flex-wrap gap-2">
        {[
          ['Liquidity', compact(a.reserve_in_usd)],
          ['24h volume', compact(a.volume_usd.h24)],
          ['Value (FDV)', compact(a.fdv_usd)],
          ['24h buys / sells', `${tx.buys} / ${tx.sells}`],
          ['1h', pct(a.price_change_percentage.h1)],
          ['Age', ago(a.pool_created_at)],
        ].map(([k, v]) => (
          <View key={k} className="min-w-[30%] flex-1 rounded-2xl bg-surface p-3">
            <Text className="font-sans text-xs text-muted">{k}</Text>
            <Text className="font-sans-semibold text-base text-ink">{v}</Text>
          </View>
        ))}
      </View>

      {info.isLoading ? null : <SafeLabel v={verdict(info.data?.data.attributes)} />}
      <SafetyCard safe={safe} loading={info.isLoading} score={info.data?.data.attributes.gt_score ?? null} />

      {mint && base ? <SwapBox mint={mint} sym={sym} decimals={base.attributes.decimals} priceUsd={Number(a.base_token_price_usd)} level={safe?.level} /> : null}

      <View className="-mx-5">
        <Band>Latest trades</Band>
        {trades.data?.data.slice(0, 15).map((t) => (
          <Row
            key={t.id}
            onPress={() => Linking.openURL(`https://solscan.io/tx/${t.attributes.tx_hash}`)}
            title={<Text className={`font-sans-semibold text-base ${t.attributes.kind === 'buy' ? 'text-good' : 'text-bad'}`}>{t.attributes.kind === 'buy' ? 'Buy' : 'Sell'}</Text>}
            sub={`${ago(t.attributes.block_timestamp)} ago`}
            trail={<Text className="font-sans-semibold text-base text-ink">{compact(t.attributes.volume_in_usd)}</Text>}
          />
        ))}
        {trades.isError ? <ErrorText>Trades unavailable.</ErrorText> : null}
      </View>

      <GeckoTerminalNote />
      <CoinGeckoNote />
    </Screen>
  )
}

function SafetyCard({ safe, loading, score }: { safe: ReturnType<typeof safety> | null; loading: boolean; score: number | null }) {
  if (loading) return <View className="h-24 rounded-2xl bg-surface-2" />
  if (!safe) return null
  const tone = { good: ['bg-good-soft', 'text-good', 'Looks OK'], warn: ['bg-warn-soft', 'text-warn', 'Be careful'], bad: ['bg-bad-soft', 'text-bad', 'High risk'] }[safe.level]
  return (
    <View className={`gap-1 rounded-2xl p-4 ${tone[0]}`}>
      <Text className={`font-sans-bold text-base ${tone[1]}`}>{`${tone[2]}${score != null ? ` · trust ${score.toFixed(0)}/100` : ''}`}</Text>
      {safe.reasons.length ? safe.reasons.map((r) => <Text key={r} className={`font-sans text-sm ${tone[1]}`}>{`• ${r}`}</Text>) : <Text className={`font-sans text-sm ${tone[1]}`}>No red flags found.</Text>}
    </View>
  )
}

function SwapBox({ mint, sym, decimals, priceUsd, level }: { mint: string; sym: string; decimals: number; priceUsd: number; level?: 'good' | 'warn' | 'bad' }) {
  const muted = useCSSVariable('--color-muted')
  const [side, setSide] = useState<'buy' | 'sell'>('buy')
  const [cash, setCash] = useState<Cash>(mint === SOL_MINT ? 'USDC' : 'SOL')
  const [amount, setAmount] = useState('')
  const [q, setQ] = useState<Quote | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [sig, setSig] = useState<string | null>(null)

  const c = CASH[cash]
  const [inMint, inDec, outMint, outDec, inSym, outSym] =
    side === 'buy' ? [c.mint, c.decimals, mint, decimals, cash, sym] : [mint, decimals, c.mint, c.decimals, sym, cash]
  const units = toBase(amount, inDec)
  const out = q ? Number(q.outAmount) / 10 ** outDec : 0
  const minOut = q ? Number(q.otherAmountThreshold) / 10 ** outDec : 0
  const impact = q ? Number(q.priceImpactPct) * 100 : 0
  const worth = side === 'sell' ? Number(amount) * priceUsd : out * priceUsd

  async function getQuote() {
    setErr(null)
    setSig(null)
    setQ(null)
    setBusy(true)
    try {
      setQ(await quote(inMint, outMint, units))
    } catch (e) {
      setErr((e as Error).message === 'No route for that amount' ? 'No route for that amount. Try a different size.' : "Couldn't get a price. Try again.")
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
      const s = await swap(q, address)
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      setSig(s)
      setQ(null)
      setAmount('')
    } catch (e) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {})
      setErr(swapError(e))
    } finally {
      setBusy(false)
    }
  }

  const confirm = () =>
    level === 'bad'
      ? Alert.alert('High-risk token', `${sym} failed the safety check. You could lose everything you put in.`, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Swap anyway', style: 'destructive', onPress: run },
        ])
      : run()

  return (
    <View className="gap-3 rounded-2xl bg-surface p-4">
      <Tabs value={side} options={SIDES} onChange={(s) => (setSide(s), setQ(null), setAmount(''))} />
      <View className="flex-row gap-2">
        {(Object.keys(CASH) as Cash[])
          .filter((k) => CASH[k].mint !== mint)
          .map((k) => (
            <Pressable key={k} onPress={() => (setCash(k), setQ(null))} accessibilityRole="radio" accessibilityState={{ selected: k === cash }} className={`rounded-full px-4 py-2 ${k === cash ? 'bg-brand-soft' : 'bg-surface-2'}`}>
              <Text className={`font-sans-semibold text-sm ${k === cash ? 'text-brand' : 'text-muted'}`}>{side === 'buy' ? `Pay with ${k}` : `Get ${k}`}</Text>
            </Pressable>
          ))}
      </View>
      <TextInput
        className={inputClass}
        keyboardType="decimal-pad"
        placeholder={`Amount in ${inSym}`}
        placeholderTextColor={String(muted)}
        value={amount}
        onChangeText={(v) => (setAmount(v.replace(/[^\d.]/g, '')), setQ(null))}
        accessibilityLabel={`Amount in ${inSym}`}
      />
      {q ? (
        <View className="gap-1">
          <Text className="font-sans-semibold text-base text-ink">{`You get ≈ ${out.toPrecision(6)} ${outSym}`}</Text>
          <Text className="font-sans text-sm text-muted">{`At least ${minOut.toPrecision(6)} ${outSym} · price impact ${impact.toFixed(2)}%`}</Text>
          <Text className="font-sans text-sm text-muted">{`${sym} worth ≈ ${usd(worth)}`}</Text>
          {impact > 5 ? <Text className="font-sans text-sm text-bad">Big price impact: you lose a lot to the pool on this size.</Text> : null}
        </View>
      ) : null}
      <ErrorText>{err}</ErrorText>
      {sig ? (
        <Pressable onPress={() => Linking.openURL(`https://solscan.io/tx/${sig}`)}>
          <Chip tone="good" icon="check">Swap confirmed · view</Chip>
        </Pressable>
      ) : null}
      {q ? (
        <Button title={`Swap ${inSym} → ${outSym}`} busy={busy} onPress={confirm} />
      ) : (
        <Button kind="soft" title="Get price" busy={busy} disabled={units <= 0n} onPress={getQuote} />
      )}
      <Text className="font-sans text-xs text-muted">Routed by Jupiter. Your wallet signs and pays the network fee.</Text>
    </View>
  )
}
