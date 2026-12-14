import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { router } from 'expo-router'
import { Image, Pressable, Text, TextInput, View } from 'react-native'
import { useCSSVariable } from 'uniwind'
import { EmptyState, ListScreen, Loading, Pad } from '../../components/programs/kit'
import { Band, Button, CoinGeckoNote, ErrorText, GeckoTerminalNote, inputClass, Row, Tabs } from '../../components/ui'
import { connect, useAccount } from '../../lib/chain/account'
import { cgData, compact, pct, price, tokenFor, usd, type Balances, type Pnl, type PoolList } from '../../lib/market'
import { useRates } from '../../lib/rates'

// Trade station: Solana mainnet pools from GeckoTerminal (CoinGecko onchain API, via our proxy).
// Tap a pool → chart, safety check, live trades, swap (Jupiter, signed in the wallet app).

const TABS = [['trending', 'Trending'], ['new', 'New'], ['search', 'Search'], ['mine', 'Portfolio']] as const
type Tab = (typeof TABS)[number][0]
const SOL = 'onchain/networks/solana'

export default function Trade() {
  useRates()
  const [tab, setTab] = useState<Tab>('trending')
  const [query, setQuery] = useState('')
  const muted = useCSSVariable('--color-muted')
  const path =
    tab === 'trending' ? `${SOL}/trending_pools?include=base_token&duration=24h`
    : tab === 'new' ? `${SOL}/new_pools?include=base_token`
    : `onchain/search/pools?network=solana&include=base_token&query=${encodeURIComponent(query.trim())}`
  const pools = useQuery({
    queryKey: ['trade-pools', path],
    queryFn: () => cgData<PoolList>(path),
    enabled: tab !== 'mine' && (tab !== 'search' || query.trim().length >= 2),
    refetchInterval: 60_000,
  })

  return (
    <ListScreen credit={false} title="Trade" back="/explore" refreshing={pools.isRefetching} onRefresh={() => pools.refetch()}>
      <Pad className="gap-3">
        <View className="rounded-2xl bg-warn-soft p-3">
          <Text className="font-sans text-sm text-warn">Real money on Solana mainnet. Prices move fast; only trade what you can lose.</Text>
        </View>
        <View className="flex-row gap-2">
          {([['Spot', '/spot'], ['Swap', '/swap'], ['Perps', '/perps']] as const).map(([label, href]) => (
            <Pressable key={href} onPress={() => router.push(href)} accessibilityRole="button" className="h-11 flex-1 items-center justify-center rounded-full bg-surface-2 active:scale-95">
              <Text className="font-sans-semibold text-sm text-ink">{label}</Text>
            </Pressable>
          ))}
        </View>
        <Tabs value={tab} options={TABS} onChange={setTab} />
        {tab === 'search' ? (
          <TextInput
            className={inputClass}
            placeholder="Name, symbol or address"
            placeholderTextColor={String(muted)}
            value={query}
            onChangeText={setQuery}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Search pools"
          />
        ) : null}
      </Pad>

      {tab === 'mine' ? (
        <Portfolio />
      ) : (
        <>
          <Pad>
            <ErrorText>{pools.error ? "Couldn't load the market. Pull to try again." : null}</ErrorText>
          </Pad>
          {pools.isLoading ? <Loading /> : null}
          {pools.data && !pools.data.data.length ? <EmptyState icon="explore" title="Nothing found" sub="Try another name or paste the full address." /> : null}
          <View>
            {pools.data?.data.map((p) => {
              const a = p.attributes
              const t = tokenFor(pools.data!, p.relationships.base_token)
              const ch = Number(a.price_change_percentage.h24)
              return (
                <Row
                  key={p.id}
                  href={`/trade/${a.address}`}
                  icon={t?.attributes.image_url ? <Image source={{ uri: t.attributes.image_url }} className="size-10 rounded-full" /> : <View className="size-10 rounded-full bg-surface-2" />}
                  title={a.name}
                  sub={`Liquidity ${compact(a.reserve_in_usd)} · Vol ${compact(a.volume_usd.h24)}`}
                  trail={
                    <View className="items-end">
                      <Text className="font-sans-semibold text-base text-ink">{price(a.base_token_price_usd)}</Text>
                      <Text className={`font-sans text-xs ${ch >= 0 ? 'text-good' : 'text-bad'}`}>{pct(ch)}</Text>
                    </View>
                  }
                />
              )
            })}
          </View>
        </>
      )}

      <Pad className="gap-1">
        <GeckoTerminalNote />
        <CoinGeckoNote />
      </Pad>
    </ListScreen>
  )
}

/** Connected wallet's mainnet holdings + profit/loss (CoinGecko wallet endpoints, Analyst plan). */
function Portfolio() {
  const { profile } = useAccount()
  const a = profile?.address
  const bal = useQuery({ queryKey: ['trade-bal', a], queryFn: () => cgData<Balances>(`onchain/wallets/${a}/balances?networks=solana`), enabled: !!a })
  const pnl = useQuery({ queryKey: ['trade-pnl', a], queryFn: () => cgData<Pnl>(`onchain/wallets/${a}/pnl?networks=solana`), enabled: !!a })
  if (!a)
    return (
      <Pad className="gap-3">
        <EmptyState icon="lock" title="Connect to see your holdings" sub="Kin reads your wallet's mainnet balances. Nothing moves." />
        <Button title="Connect" onPress={() => connect().catch(() => {})} />
      </Pad>
    )
  if (bal.isLoading) return <Loading />
  const b = bal.data?.data.attributes
  const p = pnl.data?.data.attributes
  const pnlOf = (addr: string) => p?.token_stats.find((s) => s.address === addr)
  const sum = (x?: string | null) => Number(x ?? 0)
  return (
    <View>
      <Pad className="gap-1">
        <ErrorText>{bal.error ? "Couldn't load your holdings." : null}</ErrorText>
        {b ? <Text className="font-display text-4xl text-ink">{usd(Number(b.total_value_usd))}</Text> : null}
        {p ? (
          <Text className="font-sans text-sm text-muted">
            {`Realized ${usd(sum(p.total_realized_pnl_usd))} · Open ${usd(sum(p.total_unrealized_pnl_usd))}`}
          </Text>
        ) : null}
      </Pad>
      <Band>Holdings</Band>
      {b?.balances.length ? (
        b.balances.map((t) => {
          const s = pnlOf(t.address)
          const open = sum(s?.unrealized_pnl_usd)
          const amt = t.balance ?? String(Number(t.balance_raw) / 10 ** t.decimals)
          return (
            <Row
              key={t.address}
              title={t.symbol}
              sub={`${Number(amt).toPrecision(5)} · ${t.price_usd ? price(t.price_usd) : 'no price'}`}
              trail={
                <View className="items-end">
                  <Text className="font-sans-semibold text-base text-ink">{usd(sum(t.value_usd))}</Text>
                  {s ? <Text className={`font-sans text-xs ${open >= 0 ? 'text-good' : 'text-bad'}`}>{`${open >= 0 ? '+' : '−'}${usd(Math.abs(open))}`}</Text> : null}
                </View>
              }
            />
          )
        })
      ) : (
        <EmptyState icon="money" title="Nothing here yet" sub="Your mainnet holdings show up here." />
      )}
    </View>
  )
}
