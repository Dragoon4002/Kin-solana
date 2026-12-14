import { useQuery } from '@tanstack/react-query'
import { useIsFocused } from 'expo-router'
import { RefreshControl, ScrollView, Text, View } from 'react-native'
import { useCSSVariable } from 'uniwind'
import { useNow } from '../components/programs/kit'
import { Amount, Band, Empty, ErrorText, IconTile, Money, Row, Screen, type IconName } from '../components/ui'
import { useAccount } from '../lib/chain/account'
import { getBalance } from '../lib/chain/activity'
import type { Address } from '../lib/chain/chain'
import { listMandates } from '../lib/chain/mandates'
import { formatMoney } from '../lib/chain/money'
import { circlePart, escrowPart, mandatePart, potPart, streamPart, sum, type Part } from '../lib/chain/overview'
import { isJar, listCircles, listEscrows, listPots, listStreams } from '../lib/chain/programs'
import { shortAddr } from '../lib/chain/names'
import { walletTokens, type Holding, type Net } from '../lib/chain/tokens'
import { usd } from '../lib/market'
import { useMarkets } from '../lib/practice'
import { useRates } from '../lib/rates'

// Lists use getProgramAccounts (public devnet: 40/10 s per method), so they never poll; keys shared with the program screens.
const STALE = 30_000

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

  const of = (parts: Part[] | undefined) => sum(parts ?? [])
  const places: [string, IconName, string | undefined, Part][] = [
    ['Wallet', 'money', undefined, { yours: balance.data ?? 0n, coming: 0n }],
    ['Savings jars', 'jars', '/jars', of(pots.data?.filter(isJar).map((x) => potPart(x, me)))],
    ['Family pots', 'pot', '/pot', of(pots.data?.filter((x) => !isJar(x)).map((x) => potPart(x, me)))],
    ['Allowances', 'allowance', '/allowance', of(streams.data?.map((x) => streamPart(x, me, t)))],
    ['Circles', 'circle', '/circle', of(circles.data?.map((x) => circlePart(x, me)))],
    ['Gifts & held', 'gift', '/gift', of(escrows.data?.map((x) => escrowPart(x, me)))],
    ['AutoPay', 'schedule', '/autopay', of(mandates.data?.map((x) => mandatePart(x, me, t)))],
  ]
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
    <Screen credit title="Your money" back="/home" wide scroll={false}>
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-4 pb-8"
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} colors={[brand]} tintColor={brand} />}
      >
        {me ? <Distribution me={me} /> : null}
        {!me ? <Empty>Connect your wallet to see its tokens.</Empty> : null}
        {me ? section('devnet', 'Kin money (devnet)') : null}
        {me ? section('mainnet', 'Real money (mainnet)') : null}
      </ScrollView>
    </Screen>
  )
}
