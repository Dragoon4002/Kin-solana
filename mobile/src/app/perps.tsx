import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Pressable, Text, TextInput, View } from 'react-native'
import { useCSSVariable } from 'uniwind'
import { ListScreen, Loading, Pad } from '../components/programs/kit'
import { Band, Button, CoinGeckoNote, ErrorText, inputClass, Row, Tabs } from '../components/ui'
import { cgData, compact, pct, price, usd } from '../lib/market'
import { useRates } from '../lib/rates'

// Perps: perpetual futures across venues from CoinGecko /derivatives (price, funding, open interest, basis).
// ponytail: order ticket only estimates; opening positions needs a Solana perps venue (Drift / Jupiter Perps) — next step.

type Perp = {
  market: string; symbol: string; index_id: string; price: string; price_percentage_change_24h: number | null
  contract_type: string; index: number | null; basis: number | null; funding_rate: number | null
  open_interest: number | null; volume_24h: number | null
}
const ASSETS = [['SOL', 'SOL'], ['BTC', 'BTC'], ['ETH', 'ETH'], ['JUP', 'JUP']] as const
type Asset = (typeof ASSETS)[number][0]
const SIDES = [['long', 'Long'], ['short', 'Short']] as const
const LEVERAGE = [2, 5, 10, 20]

export default function Perps() {
  useRates()
  const muted = useCSSVariable('--color-muted')
  const [asset, setAsset] = useState<Asset>('SOL')
  const [side, setSide] = useState<'long' | 'short'>('long')
  const [size, setSize] = useState('')
  const [lev, setLev] = useState(5)
  const q = useQuery({ queryKey: ['derivatives'], queryFn: () => cgData<Perp[]>('derivatives'), refetchInterval: 60_000, staleTime: 30_000 })

  const rows = (q.data ?? [])
    .filter((d) => d.index_id === asset && d.contract_type === 'perpetual' && (d.open_interest ?? 0) > 0)
    .sort((a, b) => (b.open_interest ?? 0) - (a.open_interest ?? 0))
    .slice(0, 15)
  const oi = rows.reduce((s, r) => s + (r.open_interest ?? 0), 0)
  // Open-interest-weighted price and funding: the "market" view across venues.
  const avg = (f: (r: Perp) => number) => (oi ? rows.reduce((s, r) => s + f(r) * (r.open_interest ?? 0), 0) / oi : 0)
  const mark = avg((r) => Number(r.price))
  const funding = avg((r) => r.funding_rate ?? 0) // % per funding interval (usually 8h)
  const usdSize = Number(size)
  const liq = mark && lev ? (side === 'long' ? mark * (1 - 1 / lev) : mark * (1 + 1 / lev)) : 0 // ponytail: ignores fees + maintenance margin

  return (
    <ListScreen title="Perps" back="/explore" refreshing={q.isRefetching} onRefresh={() => q.refetch()}>
      <Pad className="gap-3">
        <View className="rounded-2xl bg-warn-soft p-3">
          <Text className="font-sans text-sm text-warn">Leverage multiplies gains and losses. You can lose everything you put in.</Text>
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
            <Button title="Opening positions comes next" disabled onPress={() => {}} />
          </Pad>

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

      <Pad>
        <CoinGeckoNote />
      </Pad>
    </ListScreen>
  )
}
