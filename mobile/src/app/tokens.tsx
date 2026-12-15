import { useQueries, useQuery } from '@tanstack/react-query'
import { useIsFocused } from 'expo-router'
import { useState } from 'react'
import { RefreshControl, ScrollView, Text, View } from 'react-native'
import { useCSSVariable } from 'uniwind'
import { useNow } from '../components/programs/kit'
import { LineChart } from '../components/trade/Chart'
import { Amount, Band, Empty, ErrorText, GeckoTerminalNote, IconTile, Money, Row, SafeLabel, Screen, Tabs, type IconName } from '../components/ui'
import { useAccount } from '../lib/chain/account'
import { getBalance } from '../lib/chain/activity'
import type { Address } from '../lib/chain/chain'
import { listMandates } from '../lib/chain/mandates'
import { formatMoney, getCurrency } from '../lib/chain/money'
import { PLACES, places as overviewPlaces, type Part } from '../lib/chain/overview'
import { listCircles, listEscrows, listPots, listStreams } from '../lib/chain/programs'
import { shortAddr } from '../lib/chain/names'
import { walletTokens, type Holding, type Net } from '../lib/chain/tokens'
import { cgData, tokenInfo, usd, valueSeries, verdict, type Series, type Verdict } from '../lib/market'
import { useMarkets } from '../lib/practice'
import { local, useRates } from '../lib/rates'

// Lists use getProgramAccounts (public devnet: 40/10 s per method), so they never poll; keys shared with the program screens.
const STALE = 30_000

const RANGES = [['7', '7D'], ['30', '30D']] as const

/** Wallet value over 7/30 days in local money: today's holdings × CoinGecko market_chart per coin.
 *  ponytail: holdings assumed constant over the window (no balance history); the caption says so. */
function ValueChart({ held }: { held: Holding[] }) {
  const [days, setDays] = useState<(typeof RANGES)[number][0]>('7')
  const cur = getCurrency()
  const qty = new Map<string, number>()
  for (const h of held) if (h.cg) qty.set(h.cg, (qty.get(h.cg) ?? 0) + h.amount)
  const charts = useQueries({
    queries: [...qty.keys()].map((id) => ({
      queryKey: ['value-chart', id, cur, days],
      queryFn: () => cgData<Series>(`coins/${id}/market_chart?vs_currency=${cur.toLowerCase()}&days=${days}`),
      staleTime: 300_000,
    })),
  })
  if (!qty.size) return null
  const series = charts.every((c) => c.data) ? valueSeries([...qty.values()].map((n, i) => ({ qty: n, prices: charts[i].data!.prices }))) : []
  return (
    <View className="gap-2 px-5">
      <Tabs value={days} options={RANGES} onChange={setDays} />
      {series.length > 1 ? (
        <LineChart points={series.map(([t, v]) => ({ t, v }))} height={140} fmt={(v) => local(v, cur)} />
      ) : charts.some((c) => c.isError) ? (
        <ErrorText>Chart unavailable.</ErrorText>
      ) : (
        <View className="h-[164px] rounded-2xl bg-surface-2" />
      )}
      <Text className="font-sans text-xs text-muted">Wallet tokens, as if you held today&apos;s amounts all along · Data by CoinGecko</Text>
    </View>
  )
}

/** Where my money sits: wallet + every Kin program (what was the /money page), as one bar + a row per place. */
function Distribution({ me }: { me: Address }) {
  const focused = useIsFocused()
  const t = useNow(30_000)
  const [brand, line] = useCSSVariable(['--color-brand', '--color-line']) as string[]
  const balance = useQuery({ queryKey: ['balance', me], queryFn: () => getBalance(me), refetchInterval: focused ? 6000 : false })
  const pots = useQuery({ queryKey: ['pots', me], queryFn: () => listPots(me), staleTime: STALE })
  const streams = useQuery({ queryKey: ['streams', me], queryFn: () => listStreams(me), staleTime: STALE })
  const circles = useQuery({ queryKey: ['circles', me], queryFn: () => listCircles(me), staleTime: STALE })
  const escrows = useQuery({ queryKey: ['escrows', me], queryFn: () => listEscrows(me).then((r) => r.escrows), staleTime: STALE })
  const mandates = useQuery({ queryKey: ['mandates', me], queryFn: () => listMandates(me), staleTime: STALE })
  const all = [balance, pots, streams, circles, escrows, mandates]

  const parts = overviewPlaces(
    { balance: balance.data, pots: pots.data, streams: streams.data, circles: circles.data, escrows: escrows.data, mandates: mandates.data },
    me,
    t,
  )
  const META: [IconName, string | undefined][] = [
    ['money', undefined], ['jars', '/jars'], ['pot', '/pot'], ['allowance', '/allowance'], ['circle', '/circle'], ['gift', '/gift'], ['schedule', '/autopay'],
  ]
  const places = PLACES.map((name, i) => [name, META[i][0], META[i][1], parts[i]] as [string, IconName, string | undefined, Part])
  const total = places.reduce((a, [, , , p]) => a + p.yours, 0n)
  const coming = places.reduce((a, [, , , p]) => a + p.coming, 0n)
  const shown = places.filter(([, , , p], i) => i === 0 || p.yours > 0n || p.coming > 0n)
  const loading = all.some((q) => q.isPending)
  const failed = all.some((q) => q.isError && q.data === undefined)
  // Brand at falling strength per place: one hue, matches the theme.
  const tone = (i: number) => ({ backgroundColor: brand, opacity: 1 - i * 0.13 })

  return (
    <View>
      <View className="gap-1 px-5 pt-2">
        <Text className="font-sans text-sm text-muted">Total yours</Text>
        {loading ? <View className="h-14 w-52 rounded-2xl bg-surface-2" /> : <Amount value={formatMoney(total)} secret />}
        {coming > 0n ? <Text className="font-sans text-sm text-muted">Coming to you {formatMoney(coming)}</Text> : null}
        {failed ? <Text className="font-sans text-sm text-muted">Some places didn&apos;t load, so the total may be low.</Text> : null}
        <View className="mt-3 h-3 flex-row overflow-hidden rounded-full" style={{ backgroundColor: line }} accessibilityElementsHidden>
          {total > 0n
            ? places.map(([name, , , p], i) => (p.yours > 0n ? <View key={name} style={[{ flex: Number(p.yours) }, tone(i)]} /> : null))
            : null}
        </View>
      </View>
      <Band>Where it is</Band>
      {shown.map(([name, icon, href, p]) => {
        const i = places.findIndex(([n]) => n === name)
        const pct = total > 0n ? Math.round((Number(p.yours) / Number(total)) * 100) : 0
        return (
          <Row
            key={name}
            href={href}
            icon={<IconTile name={icon} size={44} />}
            title={
              <View className="flex-row items-center gap-2">
                <View className="size-2.5 rounded-full" style={tone(i)} />
                <Text className="font-sans-semibold text-base text-ink">{name}</Text>
              </View>
            }
            sub={p.coming > 0n ? `${pct}% · ${formatMoney(p.coming)} coming` : `${pct}%`}
            trail={<Money units={p.yours} size="sm" />}
          />
        )
      })}
    </View>
  )
}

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

  // Mainnet safety label: tokens we know (h.cg) are on CoinGecko; anything else asks GeckoTerminal. Unknown ones fold away as spam.
  const unlisted = (q.data?.mainnet ?? []).filter((h) => !h.cg).map((h) => h.mint)
  const infos = useQueries({ queries: unlisted.map(tokenInfo) })
  const [showHidden, setShowHidden] = useState(false)
  const verdictOf = (h: Holding): Verdict | null => {
    if (h.net === 'devnet') return null
    if (h.cg) return { kind: 'listed', reason: '' }
    const i = infos[unlisted.indexOf(h.mint)]
    return !i || i.isPending ? null : verdict(i.data?.data.attributes)
  }

  const row = (h: Holding) => {
    const v = value(h)
    const safe = verdictOf(h)
    const addr = h.mint === 'SOL' ? 'Network fee money' : shortAddr(h.mint)
    return (
      <Row
        key={`${h.net}${h.mint}`}
        icon={<IconTile name={h.symbol === 'USDC' ? 'dollar' : 'money'} size={44} />}
        title={h.symbol ?? 'Unknown token'}
        sub={safe ? <View><Text numberOfLines={1} className="font-sans text-sm text-muted">{addr}</Text><SafeLabel v={safe} /></View> : addr}
        trail={
          <View className="items-end">
            <Text className="font-sans-semibold text-base text-ink">{fmtAmount(h.amount)}</Text>
            {v !== null ? <Text className="font-sans text-xs text-muted">{usd(v)}</Text> : null}
          </View>
        }
      />
    )
  }

  const section = (net: Net, title: string) => {
    const list = q.data?.[net]
    const hidden = list?.filter((h) => verdictOf(h)?.kind === 'unknown') ?? []
    return (
      <View>
        <Band>{title}</Band>
        {list === null ? (
          <View className="px-5"><ErrorText>{`Couldn't load ${net}. Pull to try again.`}</ErrorText></View>
        ) : !list ? (
          <View className="gap-3 px-5 py-2">{[0, 1].map((k) => <View key={k} className="h-12 rounded-2xl bg-surface-2" />)}</View>
        ) : (
          <>
            {list.filter((h) => !hidden.includes(h)).map(row)}
            {hidden.length ? (
              <Row
                onPress={() => setShowHidden((x) => !x)}
                icon={<IconTile name="money" size={44} />}
                title={`Hidden: possible spam (${hidden.length})`}
                sub="Not on CoinGecko. Don't open links or send to them."
                trail={showHidden ? 'Hide' : 'Show'}
              />
            ) : null}
            {showHidden ? hidden.map(row) : null}
            {net === 'mainnet' ? <View className="px-5 pt-2"><GeckoTerminalNote /></View> : null}
          </>
        )}
      </View>
    )
  }

  return (
    <Screen credit title="Your money" back="/home" wide scroll={false}>
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-4 pb-8"
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} colors={[brand]} tintColor={brand} />}
      >
        {me ? <Distribution me={me} /> : null}
        {q.data ? <ValueChart held={[...(q.data.devnet ?? []), ...(q.data.mainnet ?? [])]} /> : null}
        {!me ? <Empty>Connect your wallet to see its tokens.</Empty> : null}
        {me ? section('devnet', 'Kin money (devnet)') : null}
        {me ? section('mainnet', 'Real money (mainnet)') : null}
      </ScrollView>
    </Screen>
  )
}
