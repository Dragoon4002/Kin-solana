import { useQuery } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Image, Pressable, Text, View } from 'react-native'
import { Loading, MoneyInput } from '../../components/programs/kit'
import { LineChart } from '../../components/trade/Chart'
import { Amount, Button, Chip, CoinGeckoNote, ErrorText, Screen, Tabs } from '../../components/ui'
import { FX, getCurrency } from '../../lib/chain/money'
import { cgData, pct, price, usd, type Series } from '../../lib/market'
import { buy, sell, useBook, useMarkets } from '../../lib/practice'
import { useRates } from '../../lib/rates'

const RANGES = [['1', '1D'], ['7', '7D'], ['30', '30D']] as const
const SIDES = [['buy', 'Buy'], ['sell', 'Sell']] as const

export default function PracticeCoin() {
  useRates()
  const { id, side: s0, amount: a0 } = useLocalSearchParams<{ id: string; side?: string; amount?: string }>() // side/amount: voice pre-fill
  const book = useBook()
  const markets = useMarkets()
  const coin = markets.data?.find((c) => c.id === id)
  const [days, setDays] = useState<(typeof RANGES)[number][0]>('7')
  const [side, setSide] = useState<'buy' | 'sell'>(s0 === 'sell' ? 'sell' : 'buy')
  const [amount, setAmount] = useState(a0 && /^\d{0,9}(\.\d{0,2})?$/.test(a0) ? a0 : '')
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const chart = useQuery({
    queryKey: ['practice-chart', id, days],
    queryFn: () => cgData<Series>(`coins/${id}/market_chart?vs_currency=usd&days=${days}`),
    enabled: !!id,
    staleTime: 120_000,
  })

  if (!coin) return <Screen credit={false} title="Practice trading" back="/practice">{markets.isPending ? <Loading /> : <ErrorText>{"Couldn't find that coin."}</ErrorText>}</Screen>

  const pos = book.pos[coin.id]
  const rate = FX[getCurrency()] ?? 1
  const dollars = Number(amount) / rate // typed in local currency
  const sym = coin.symbol.toUpperCase()
  const pl = pos ? pos.qty * coin.current_price - pos.cost : 0

  function trade() {
    setErr(null)
    setDone(null)
    try {
      ;(side === 'buy' ? buy : sell)(coin!, dollars)
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      setDone(`${side === 'buy' ? 'Bought' : 'Sold'} ${(dollars / coin!.current_price).toPrecision(4)} ${sym} for ${usd(dollars)}`)
      setAmount('')
    } catch (e) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {})
      setErr((e as Error).message)
    }
  }
  const max = () => setAmount((Math.floor((side === 'buy' ? book.cash : (pos?.qty ?? 0) * coin.current_price) * rate * 100) / 100).toFixed(2)) // round down: never more than there is

  return (
    <Screen
      credit={false}
      title={coin.name}
      back="/practice"
      footer={<Button title={side === 'buy' ? `Buy ${sym}` : `Sell ${sym}`} disabled={!(dollars > 0)} onPress={trade} />}
    >
      <View className="flex-row items-center gap-3">
        <Image source={{ uri: coin.image }} className="size-10 rounded-full" />
        <View className="flex-1">
          <Text className="font-display text-4xl text-ink">{price(coin.current_price)}</Text>
          <Text className="font-sans text-xs text-muted">{`${usd(coin.current_price)} in your money`}</Text>
        </View>
        <Chip tone={(coin.price_change_percentage_24h ?? 0) >= 0 ? 'good' : 'bad'}>{`${pct(coin.price_change_percentage_24h)} today`}</Chip>
      </View>

      <Tabs value={days} options={RANGES} onChange={setDays} />
      {chart.data ? (
        <LineChart points={chart.data.prices.map(([t, v]) => ({ t, v }))} fmt={price} />
      ) : (
        <View className="h-[200px] items-center justify-center">{chart.isError ? <ErrorText>Chart unavailable.</ErrorText> : <Loading />}</View>
      )}
      <View className="flex-row justify-between">
        <Text className="font-sans text-xs text-muted">{`24h low ${price(coin.low_24h)}`}</Text>
        <Text className="font-sans text-xs text-muted">{`24h high ${price(coin.high_24h)}`}</Text>
      </View>

      {pos ? (
        <View className="gap-1 rounded-2xl bg-surface p-4">
          <Text className="font-sans-semibold text-xs uppercase tracking-widest text-muted">You hold</Text>
          <Amount value={usd(pos.qty * coin.current_price)} size="md" />
          <Text className={`font-sans text-sm ${pl >= 0 ? 'text-good' : 'text-bad'}`}>
            {`${pos.qty.toPrecision(4)} ${sym} · ${pl >= 0 ? '+' : '−'}${usd(Math.abs(pl))} (${pct((pl / pos.cost) * 100)})`}
          </Text>
        </View>
      ) : null}

      <Tabs value={side} options={SIDES} onChange={(s) => (setSide(s), setErr(null), setDone(null))} />
      <MoneyInput
        label={side === 'buy' ? 'Spend' : 'Sell worth'}
        value={amount}
        onChange={setAmount}
        hint={dollars > 0 ? `≈ ${(dollars / coin.current_price).toPrecision(4)} ${sym}` : `${usd(book.cash)} practice cash`}
      />
      <Pressable onPress={max} accessibilityRole="button" className="self-start rounded-full bg-surface-2 px-4 py-2">
        <Text className="font-sans-semibold text-sm text-ink">{side === 'buy' ? 'Use all cash' : 'Sell all'}</Text>
      </Pressable>
      <ErrorText>{err}</ErrorText>
      {done ? <Chip tone="good" icon="check">{done}</Chip> : null}
      <Text className="font-sans text-xs text-muted">Practice only: no real money moves.</Text>
      <CoinGeckoNote />
    </Screen>
  )
}
