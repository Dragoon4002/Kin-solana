import { useQuery } from '@tanstack/react-query'
import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Text, View } from 'react-native'
import { Loading, MoneyInput } from '../components/programs/kit'
import { LineChart } from '../components/trade/Chart'
import { Amount, Chip, ErrorText, Row, Screen, Tabs } from '../components/ui'
import { getCurrency } from '../lib/chain/money'
import { grown, pastPrices, pct } from '../lib/market'
import { COINS, useMarkets } from '../lib/practice'
import { fxStats, local, useRateHistory } from '../lib/rates'
import { AGO } from '../lib/voice/say'

// "What if": a past amount in a practice coin vs kept in dollars vs kept in your currency. CoinGecko market_chart in local money.

const PERIODS = [['30', '1 month'], ['180', '6 months'], ['365', '1 year']] as const

export default function WhatIf() {
  const cur = getCurrency()
  const markets = useMarkets()
  const p = useLocalSearchParams<{ coin?: string; days?: string; amount?: string }>() // from the voice assistant
  const [coin, setCoin] = useState<string>(p.coin ?? COINS[0])
  const [days, setDays] = useState(PERIODS.find(([d]) => d === p.days)?.[0] ?? '365')
  const [amount, setAmount] = useState(p.amount ?? '1000')
  const chart = useQuery({
    queryKey: ['whatif', coin, cur, days],
    queryFn: () => pastPrices(coin, cur, days),
    staleTime: 300_000,
  })
  const fx = useRateHistory(Number(days), cur)

  const put = Number(amount) || 0
  const prices = chart.data ?? []
  const first = prices[0]?.[1] ?? 0
  const now = grown(put, prices)
  const { first: r0, now: r1 } = fxStats(fx.data ?? [])
  const inDollars = cur === 'USD' || !r0 ? put : (put * r1) / r0
  const sym = markets.data?.find((c) => c.id === coin)?.symbol.toUpperCase() ?? coin
  const change = (v: number) => (put ? pct((v / put - 1) * 100) : '')

  return (
    <Screen credit title="What if" back="/trading">
      <MoneyInput label="If I'd put in" value={amount} onChange={setAmount} />
      <Tabs value={coin} options={COINS.map((id) => [id, markets.data?.find((c) => c.id === id)?.symbol.toUpperCase() ?? id] as const)} onChange={setCoin} />
      <Tabs value={days} options={PERIODS} onChange={setDays} />

      {chart.data ? (
        <View className="gap-2">
          <Text className="font-sans text-sm text-muted">{`If you'd put ${local(put)} into ${sym} ${AGO[days]}, you'd have`}</Text>
          <Amount value={local(now)} size="xl" />
          {put ? <Chip tone={now >= put ? 'good' : 'bad'}>{`${change(now)} in ${sym}`}</Chip> : null}
          <LineChart points={prices.map(([t, v]) => ({ t, v: first ? (put * v) / first : 0 }))} fmt={(v) => local(v)} />
        </View>
      ) : chart.isError ? (
        <ErrorText>{"Couldn't load past prices. Try again in a moment."}</ErrorText>
      ) : (
        <Loading />
      )}

      {chart.data ? (
        <View>
          <Row title="Kept in dollars" sub="A digital dollar like USDC" trail={<Trail v={inDollars} c={change(inDollars)} />} />
          <Row title={`Kept in ${cur}`} sub="Cash under the mattress" trail={<Trail v={put} c={change(put)} />} />
        </View>
      ) : null}
      <Text className="font-sans text-xs text-muted">{"Past prices don't promise future ones. Just for learning."}</Text>
    </Screen>
  )
}

const Trail = ({ v, c }: { v: number; c: string }) => (
  <View className="items-end">
    <Text className="font-sans-semibold text-base text-ink">{local(v)}</Text>
    <Text className="font-sans text-xs text-muted">{c}</Text>
  </View>
)
