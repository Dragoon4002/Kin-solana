import { Alert, Image, Text, View } from 'react-native'
import { ListScreen, Loading, Pad } from '../../components/programs/kit'
import { Spark } from '../../components/trade/Chart'
import { Amount, Band, Button, Chip, CoinGeckoNote, ErrorText, Row } from '../../components/ui'
import { usd, pct, price } from '../../lib/market'
import { reset, START, useBook, useMarkets } from '../../lib/practice'
import { useRates } from '../../lib/rates'

// Practice trading: $10,000 of paper money, real CoinGecko prices. Nothing leaves the phone.

export default function Practice() {
  useRates()
  const book = useBook()
  const q = useMarkets()
  const coins = q.data ?? []
  const priceOf = (id: string) => coins.find((c) => c.id === id)?.current_price ?? 0
  const held = Object.entries(book.pos)
  const holdings = held.reduce((a, [id, p]) => a + p.qty * priceOf(id), 0)
  const inPerps = (book.perps ?? []).reduce((s, p) => s + p.margin, 0) // ponytail: perps at margin (live P/L is on Practice perps)
  const total = book.cash + holdings + inPerps
  const gain = total - START

  const confirmReset = () =>
    Alert.alert('Start over?', `Your practice money goes back to ${usd(START)} and your history is cleared.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Start over', style: 'destructive', onPress: reset },
    ])

  return (
    <ListScreen credit={false} title="Practice spot" back="/trading" refreshing={q.isRefetching} onRefresh={() => q.refetch()}>
      <Pad className="items-center gap-2">
        <Text className="font-sans-semibold text-xs uppercase tracking-widest text-muted">Practice money</Text>
        {q.data ? <Amount value={usd(total)} size="xl" /> : <View className="h-14 w-40 rounded-2xl bg-surface-2" />}
        {q.data ? <Chip tone={gain >= 0 ? 'good' : 'bad'}>{`${gain >= 0 ? '+' : '−'}${usd(Math.abs(gain))} (${pct((gain / START) * 100)}) since start`}</Chip> : null}
        <Text className="font-sans text-xs text-muted">{`${usd(book.cash)} cash${inPerps ? ` · ${usd(inPerps)} in perps` : ''} · not real money`}</Text>
      </Pad>
      <Pad>
        <ErrorText>{q.error ? "Couldn't load prices. Pull to try again." : null}</ErrorText>
      </Pad>
      {q.isPending ? <Loading /> : null}

      {held.length && q.data ? (
        <View>
          <Band>You hold</Band>
          {held.map(([id, p]) => {
            const c = coins.find((x) => x.id === id)
            const value = p.qty * priceOf(id)
            const pl = value - p.cost
            return (
              <Row
                key={id}
                href={`/practice/${id}`}
                icon={c ? <Image source={{ uri: c.image }} className="size-10 rounded-full" /> : undefined}
                title={c?.name ?? id}
                sub={`${p.qty.toPrecision(4)} ${c?.symbol.toUpperCase() ?? ''}`}
                trail={
                  <View className="items-end">
                    <Text className="font-sans-semibold text-base text-ink">{usd(value)}</Text>
                    <Text className={`font-sans text-xs ${pl >= 0 ? 'text-good' : 'text-bad'}`}>{`${pl >= 0 ? '+' : '−'}${usd(Math.abs(pl))} · ${pct((pl / p.cost) * 100)}`}</Text>
                  </View>
                }
              />
            )
          })}
        </View>
      ) : null}

      {coins.length ? (
        <View>
          <Band>Market</Band>
          {coins.map((c) => (
            <Row
              key={c.id}
              href={`/practice/${c.id}`}
              icon={<Image source={{ uri: c.image }} className="size-10 rounded-full" />}
              title={c.name}
              sub={c.symbol.toUpperCase()}
              trail={
                <View className="flex-row items-center gap-3">
                  <Spark values={c.sparkline_in_7d?.price ?? []} />
                  <View className="w-24 items-end">
                    <Text className="font-sans-semibold text-base text-ink">{price(c.current_price)}</Text>
                    <Text className={`font-sans text-xs ${(c.price_change_percentage_24h ?? 0) >= 0 ? 'text-good' : 'text-bad'}`}>{pct(c.price_change_percentage_24h)}</Text>
                  </View>
                </View>
              }
            />
          ))}
        </View>
      ) : null}

      {book.fills.length ? (
        <View>
          <Band>History</Band>
          {book.fills.slice(0, 20).map((f) => (
            <Row
              key={f.at}
              title={`${f.side === 'buy' ? 'Bought' : 'Sold'} ${f.symbol.toUpperCase()}`}
              sub={new Date(f.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
              trail={<Text className="font-sans-semibold text-base text-ink">{usd(f.qty * f.price)}</Text>}
            />
          ))}
        </View>
      ) : null}

      <Pad className="gap-3">
        <Button kind="secondary" title="Start over" onPress={confirmReset} />
        <Text className="font-sans text-xs text-muted">Prices in dollars, totals in your currency.</Text>
        <CoinGeckoNote />
      </Pad>
    </ListScreen>
  )
}
