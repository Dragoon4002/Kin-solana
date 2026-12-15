import { router, type Href } from 'expo-router'
import { useState } from 'react'
import { ActivityIndicator, Image, Text, View } from 'react-native'
import { ListScreen, Loading, Pad } from '../components/programs/kit'
import { Spark } from '../components/trade/Chart'
import { Band, ErrorText, GeckoTerminalNote, Row, SafeLabel } from '../components/ui'
import { cgData, pct, price, TOKENS, type PoolList, type Token } from '../lib/market'
import { useMarkets } from '../lib/practice'
import { useRates } from '../lib/rates'

// Spot: buy/sell popular Solana tokens at market price (mainnet, real money).
// Tap a token → its most liquid pool where it is the base token → the pool page (chart, safety, buy/sell via Jupiter).

const LISTED = TOKENS.filter((t) => t.symbol !== 'USDC' && t.symbol !== 'USDT')

export default function Spot() {
  useRates()
  const q = useMarkets(LISTED.map((t) => t.cg))
  const [opening, setOpening] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  async function open(t: Token) {
    setErr(null)
    setOpening(t.mint)
    try {
      const pools = await cgData<PoolList>(`onchain/networks/solana/tokens/${t.mint}/pools`)
      const p = pools.data.find((x) => x.relationships.base_token.data.id === `solana_${t.mint}`) ?? pools.data[0]
      if (!p) throw new Error('no pool')
      router.push(`/trade/${p.attributes.address}` as Href)
    } catch {
      setErr(`Couldn't open ${t.symbol}. Try again.`)
    } finally {
      setOpening(null)
    }
  }

  return (
    <ListScreen credit title="Spot" back="/explore" refreshing={q.isRefetching} onRefresh={() => q.refetch()}>
      <Pad className="gap-3">
        <View className="rounded-2xl bg-warn-soft p-3">
          <Text className="font-sans text-sm text-warn">Real money on Solana mainnet. Buy and sell at the market price.</Text>
        </View>
        <ErrorText>{err ?? (q.error ? "Couldn't load prices. Pull to try again." : null)}</ErrorText>
      </Pad>
      {q.isPending ? <Loading /> : null}
      {q.data ? (
        <View>
          <Band>Markets</Band>
          {LISTED.map((t) => {
            const c = q.data.find((x) => x.id === t.cg)
            if (!c) return null
            const ch = c.price_change_percentage_24h ?? 0
            return (
              <Row
                key={t.mint}
                onPress={() => open(t)}
                icon={<Image source={{ uri: c.image }} className="size-10 rounded-full" />}
                title={t.symbol}
                sub={
                  <View>
                    <Text numberOfLines={1} className="font-sans text-sm text-muted">{c.name}</Text>
                    {/* ponytail: row only exists when CoinGecko /coins/markets returned it, so it is listed by definition */}
                    <SafeLabel v={{ kind: 'listed', reason: '' }} />
                  </View>
                }
                trail={
                  opening === t.mint ? (
                    <ActivityIndicator />
                  ) : (
                    <View className="flex-row items-center gap-3">
                      <Spark values={c.sparkline_in_7d?.price ?? []} />
                      <View className="w-24 items-end">
                        <Text className="font-sans-semibold text-base text-ink">{price(c.current_price)}</Text>
                        <Text className={`font-sans text-xs ${ch >= 0 ? 'text-good' : 'text-bad'}`}>{pct(ch)}</Text>
                      </View>
                    </View>
                  )
                }
              />
            )
          })}
        </View>
      ) : null}
      <Pad className="gap-1">
        <GeckoTerminalNote />
      </Pad>
    </ListScreen>
  )
}
