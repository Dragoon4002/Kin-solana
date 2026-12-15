import { useQuery } from '@tanstack/react-query'
import { useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { Pressable, Text, TextInput, View } from 'react-native'
import { useCSSVariable } from 'uniwind'
import { ListScreen, Loading, Pad } from '../components/programs/kit'
import { Band, Button, ErrorText, inputClass, Row, Tabs } from '../components/ui'
import { cgData, compact, pct, price, usd } from '../lib/market'
import { closePerp, openPerp, perpLiq, perpPnl, useBook } from '../lib/practice'
import { useRates } from '../lib/rates'

// Practice perps: live perpetual-futures data from CoinGecko /derivatives (price, funding, open interest), paper positions.
// Margin comes from the same practice cash as practice spot (lib/practice); nothing is signed or sent.

type Perp = {
  market: string; symbol: string; index_id: string; price: string; price_percentage_change_24h: number | null
  contract_type: string; index: number | null; basis: number | null; funding_rate: number | null
  open_interest: number | null; volume_24h: number | null
}
const ASSETS = [['SOL', 'SOL'], ['BTC', 'BTC'], ['ETH', 'ETH'], ['JUP', 'JUP']] as const
type Asset = (typeof ASSETS)[number][0]
const SIDES = [['long', 'Long'], ['short', 'Short']] as const
const LEVERAGE = [2, 5, 10, 20]

/** Open-interest-weighted price and funding across venues for one asset: the "market" view. */
function market(data: Perp[] | undefined, asset: string) {
  const rows = (data ?? [])
    .filter((d) => d.index_id === asset && d.contract_type === 'perpetual' && (d.open_interest ?? 0) > 0)
    .sort((a, b) => (b.open_interest ?? 0) - (a.open_interest ?? 0))
    .slice(0, 15)
  const oi = rows.reduce((s, r) => s + (r.open_interest ?? 0), 0)
  const avg = (f: (r: Perp) => number) => (oi ? rows.reduce((s, r) => s + f(r) * (r.open_interest ?? 0), 0) / oi : 0)
  return { rows, oi, mark: avg((r) => Number(r.price)), funding: avg((r) => r.funding_rate ?? 0) } // funding: % per interval (usually 8h)
}

export default function Perps() {
  useRates()
  const muted = useCSSVariable('--color-muted')
  const p = useLocalSearchParams<{ asset?: string; side?: string; lev?: string; size?: string }>() // voice pre-fill
  const [asset, setAsset] = useState<Asset>(ASSETS.find(([a]) => a === p.asset)?.[0] ?? 'SOL')
  const [side, setSide] = useState<'long' | 'short'>(p.side === 'short' || p.side === 'sell' ? 'short' : 'long')
  const [size, setSize] = useState(p.size && /^\d{0,9}(\.\d{0,2})?$/.test(p.size) ? p.size : '')
  const [lev, setLev] = useState(LEVERAGE.includes(Number(p.lev)) ? Number(p.lev) : 5)
  const [err, setErr] = useState('')
  const book = useBook()
  const positions = book.perps ?? []
  const q = useQuery({ queryKey: ['derivatives'], queryFn: () => cgData<Perp[]>('derivatives'), refetchInterval: 60_000, staleTime: 30_000 })

  const { rows, oi, mark, funding } = market(q.data, asset)
  const markOf = (a: string) => market(q.data, a).mark
  const usdSize = Number(size)
  const liq = mark ? perpLiq({ side, entry: mark, lev }) : 0

  // Liquidate any position whose loss has eaten its margin (checked on every price refresh, ~1 min).
  useEffect(() => {
    for (const p of book.perps ?? []) {
      const m = market(q.data, p.asset).mark
      if (m && perpPnl(p, m) <= -p.margin) closePerp(p.id, m)
    }
  }, [q.data, book.perps])

  function open() {
    setErr('')
    try {
      openPerp(asset, side, usdSize, lev, mark)
      setSize('')
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not open')
    }
  }

  return (
    <ListScreen credit title="Practice perps" back="/trading" refreshing={q.isRefetching} onRefresh={() => q.refetch()}>
      <Pad className="gap-3">
        <View className="rounded-2xl bg-surface p-3">
          <Text className="font-sans text-sm text-ink">{`Pretend money on live futures prices. Practice cash ${usd(book.cash)}.`}</Text>
          <Text className="font-sans text-xs text-muted">Leverage multiplies gains and losses: a position is wiped out at its liquidation price.</Text>
        </View>
        <Tabs value={asset} options={ASSETS} onChange={setAsset} />
        <ErrorText>{q.error ? "Couldn't load futures data. Pull to try again." : null}</ErrorText>
      </Pad>
      {q.isPending ? <Loading /> : null}

      {rows.length ? (
        <>
          <Pad className="flex-row flex-wrap gap-2">
            {[
              ['Price (avg)', price(mark)],
              ['Open interest', compact(oi)],
              ['Funding (avg)', `${funding >= 0 ? '+' : ''}${funding.toFixed(4)}%`],
              ['Who pays', funding >= 0 ? 'Longs pay shorts' : 'Shorts pay longs'],
            ].map(([k, v]) => (
              <View key={k} className="min-w-[45%] flex-1 rounded-2xl bg-surface p-3">
                <Text className="font-sans text-xs text-muted">{k}</Text>
                <Text className="font-sans-semibold text-base text-ink">{v}</Text>
              </View>
            ))}
          </Pad>

          <Pad className="gap-3">
            <Text className="font-sans-semibold text-xs uppercase tracking-widest text-muted">Order</Text>
            <Tabs value={side} options={SIDES} onChange={setSide} />
            <TextInput
              className={inputClass}
              keyboardType="decimal-pad"
              placeholder="Size in dollars"
              placeholderTextColor={String(muted)}
              value={size}
              onChangeText={(v) => setSize(v.replace(/[^\d.]/g, ''))}
              accessibilityLabel="Position size in dollars"
            />
            <View className="flex-row gap-2">
              {LEVERAGE.map((l) => (
                <Pressable key={l} onPress={() => setLev(l)} accessibilityRole="radio" accessibilityState={{ selected: l === lev }} className={`h-10 flex-1 items-center justify-center rounded-full ${l === lev ? 'bg-brand-soft' : 'bg-surface'}`}>
                  <Text className={`font-sans-semibold text-sm ${l === lev ? 'text-brand' : 'text-muted'}`}>{`${l}x`}</Text>
                </Pressable>
              ))}
            </View>
            {usdSize > 0 ? (
              <View className="gap-1">
                <Text className="font-sans text-sm text-ink">{`Margin ${usd(usdSize / lev)} · position ${usd(usdSize)}`}</Text>
                <Text className="font-sans text-sm text-muted">{`${(usdSize / mark).toPrecision(4)} ${asset} at ~${price(mark)} · wiped out near ${price(liq)}`}</Text>
              </View>
            ) : null}
            <ErrorText>{err}</ErrorText>
            <Button title={`Open ${side} ${asset} (practice)`} disabled={!(usdSize > 0) || !mark} onPress={open} />
          </Pad>

          {positions.length ? (
            <View>
              <Band>Your practice positions</Band>
              {positions.map((p) => {
                const m = markOf(p.asset)
                const pnl = m ? perpPnl(p, m) : 0
                return (
                  <Row
                    key={p.id}
                    title={`${p.side === 'long' ? 'Long' : 'Short'} ${p.asset} ${p.lev}x · ${usd(p.size)}`}
                    sub={`Entry ${price(p.entry)} · now ${m ? price(m) : '…'} · wiped out at ${price(perpLiq(p))}`}
                    trail={
                      <View className="items-end gap-1">
                        <Text className={`font-sans-semibold text-base ${pnl >= 0 ? 'text-good' : 'text-bad'}`}>{`${pnl >= 0 ? '+' : '−'}${usd(Math.abs(pnl))}`}</Text>
                        <Pressable onPress={() => m && closePerp(p.id, m)} disabled={!m} accessibilityRole="button" accessibilityLabel={`Close ${p.side} ${p.asset}`} hitSlop={8} className="rounded-full bg-surface-2 px-3 py-1 active:opacity-70">
                          <Text className="font-sans-semibold text-xs text-ink">Close</Text>
                        </Pressable>
                      </View>
                    }
                  />
                )
              })}
            </View>
          ) : null}

          <View>
            <Band>Venues</Band>
            {rows.map((r) => (
              <Row
                key={r.market + r.symbol}
                title={r.market.replace(/ \((Futures|Derivatives)\)$/, '')}
                sub={`${r.symbol} · OI ${compact(r.open_interest)} · funding ${(r.funding_rate ?? 0).toFixed(4)}%`}
                trail={
                  <View className="items-end">
                    <Text className="font-sans-semibold text-base text-ink">{price(r.price)}</Text>
                    <Text className={`font-sans text-xs ${(r.price_percentage_change_24h ?? 0) >= 0 ? 'text-good' : 'text-bad'}`}>{pct(r.price_percentage_change_24h)}</Text>
                  </View>
                }
              />
            ))}
          </View>
        </>
      ) : q.data ? (
        <Pad>
          <Text className="font-sans text-sm text-muted">No futures markets found for this coin.</Text>
        </Pad>
      ) : null}

    </ListScreen>
  )
}
