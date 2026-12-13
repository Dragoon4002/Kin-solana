import { useQuery } from '@tanstack/react-query'
import { RefreshControl, ScrollView, Text, View } from 'react-native'
import { useCSSVariable } from 'uniwind'
import { Band, Empty, ErrorText, IconTile, Row, Screen } from '../components/ui'
import { useAccount } from '../lib/chain/account'
import { shortAddr } from '../lib/chain/names'
import { walletTokens, type Holding, type Net } from '../lib/chain/tokens'
import { usd } from '../lib/market'
import { useMarkets } from '../lib/practice'
import { useRates } from '../lib/rates'

// Tap the Home balance → everything this wallet holds on devnet (Kin's money) and mainnet (Trade/Swap).
// Value: devnet USDC at $1 (matches the balance); devnet SOL and unknown tokens show the amount only (test money);
// mainnet tokens we know get the live CoinGecko price.

const fmtAmount = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: n < 1 ? 6 : 4 })

export default function Tokens() {
  const me = useAccount().profile?.address
  const brand = String(useCSSVariable('--color-brand'))
  useRates()
  const q = useQuery({ queryKey: ['walletTokens', me], queryFn: () => walletTokens(me!), enabled: !!me, refetchInterval: 30_000 })
  const ids = [...new Set((q.data?.mainnet ?? []).flatMap((h) => (h.cg ? [h.cg] : [])))]
  const prices = useMarkets(ids.length ? ids : ['solana'])
  const priceOf = (id: string) => prices.data?.find((c) => c.id === id)?.current_price

  const value = (h: Holding) => {
    if (h.net === 'devnet') return h.symbol === 'USDC' ? h.amount : null
    const p = h.cg ? priceOf(h.cg) : undefined
    return p === undefined ? null : h.amount * p
  }

  const section = (net: Net, title: string) => {
    const list = q.data?.[net]
    return (
      <View>
        <Band>{title}</Band>
        {list === null ? (
          <View className="px-5"><ErrorText>{`Couldn't load ${net}. Pull to try again.`}</ErrorText></View>
        ) : !list ? (
          <View className="gap-3 px-5 py-2">{[0, 1].map((k) => <View key={k} className="h-12 rounded-2xl bg-surface-2" />)}</View>
        ) : (
          list.map((h) => {
            const v = value(h)
            return (
              <Row
                key={`${h.net}${h.mint}`}
                icon={<IconTile name={h.symbol === 'USDC' ? 'dollar' : 'money'} size={44} />}
                title={h.symbol ?? 'Unknown token'}
                sub={h.mint === 'SOL' ? 'Network fee money' : shortAddr(h.mint)}
                trail={
                  <View className="items-end">
                    <Text className="font-sans-semibold text-base text-ink">{fmtAmount(h.amount)}</Text>
                    {v !== null ? <Text className="font-sans text-xs text-muted">{usd(v)}</Text> : null}
                  </View>
                }
              />
            )
          })
        )}
      </View>
    )
  }

  return (
    <Screen title="Your tokens" back="/home" wide scroll={false}>
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-4 pb-8"
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} colors={[brand]} tintColor={brand} />}
      >
        {!me ? <Empty>Connect your wallet to see its tokens.</Empty> : null}
        {me ? section('devnet', 'Kin money (devnet)') : null}
        {me ? section('mainnet', 'Real money (mainnet)') : null}
      </ScrollView>
    </Screen>
  )
}
