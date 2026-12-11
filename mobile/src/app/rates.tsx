import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { useState } from 'react'
import { Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native'
import { useCSSVariable } from 'uniwind'
import { Amount, Band, Button, Chip, CoinGeckoNote, Empty, ErrorText, Ico, IconTile, inputClass, Row, Screen, Tabs } from '../components/ui'
import { useAccount } from '../lib/chain/account'
import { currencySymbol, getCurrency } from '../lib/chain/money'
import { getPushToken } from '../lib/push'
import { useRates } from '../lib/rates'
import { api } from '../lib/social/contacts'

// Live dollar rate back home (CoinGecko via /api/cg/rates) + one-shot "tell me when" alerts (/api/cg/alerts).
// No web page: styled like web Me/Receive (serif hero figure, Bands + full-bleed Rows, pill Tabs).

type Alert = { id: string; currency: string; above: number | null; below: number | null; at: number; firedAt: number | null }
const DIRS = [['above', 'Above'], ['below', 'Below']] as const
const fmt = (n: number, currency: string) =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)

export default function Rates() {
  const [brand, muted] = useCSSVariable(['--color-brand', '--color-muted']) as string[]
  const qc = useQueryClient()
  const { profile } = useAccount()
  const rates = useRates()
  const alerts = useQuery({ queryKey: ['alerts'], queryFn: () => api<{ alerts: Alert[] }>('/api/cg/alerts'), enabled: !!profile })
  const [dir, setDir] = useState<'above' | 'below'>('above')
  const [level, setLevel] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const cur = getCurrency()
  const r = rates.data?.rates ?? {}
  const now = r[cur]
  const others = Object.keys(r).filter((c) => c !== cur && c !== 'USD')
  const n = Number(level)
  const canAlert = cur !== 'USD'

  async function create() {
    setErr(null)
    setBusy(true)
    try {
      const expoToken = await getPushToken()
      if (!expoToken) return setErr('Alerts need the installed Kin app with notifications turned on.')
      await api('/api/cg/alerts', 'POST', { currency: cur, [dir]: n, expoToken })
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      setLevel('')
      await qc.invalidateQueries({ queryKey: ['alerts'] })
    } catch {
      setErr("Couldn't save that alert. Try again.")
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: string) {
    try {
      await api(`/api/cg/alerts?id=${encodeURIComponent(id)}`, 'DELETE', {}) // server reads a JSON body on every write
      await qc.invalidateQueries({ queryKey: ['alerts'] })
    } catch {
      setErr("Couldn't remove that alert. Try again.")
    }
  }

  return (
    <Screen wide scroll={false} title="Rates" back="/me" footer={canAlert ? <Button title="Set alert" onPress={create} busy={busy} disabled={!(n > 0)} /> : undefined}>
      {/* Own ScrollView for pull-to-refresh; header stays pinned above it. */}
      <ScrollView
        className="flex-1"
        contentContainerClassName="pb-8 gap-4"
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={rates.isRefetching || alerts.isRefetching}
            onRefresh={() => void Promise.all([rates.refetch(), alerts.refetch()])}
            colors={[brand]}
            tintColor={brand}
          />
        }
      >
        <View className="items-center gap-1 px-5 pb-2">
          <Text className="font-sans text-sm text-muted">What a dollar gets back home, right now</Text>
          {now ? <Amount value={fmt(now, cur)} size="xl" /> : <Text className="font-display text-6xl text-muted">…</Text>}
          <Text className="font-sans-semibold text-sm text-ink">$1.00 = {now ? fmt(now, cur) : '…'}</Text>
          {rates.isError ? <Chip tone="warn">Showing the last rate we had</Chip> : null}
        </View>

        {others.length ? (
          <View>
            <Band>Other places</Band>
            {others.map((c) => (
              <Row key={c} title={c} trail={<Text className="font-sans-semibold text-base text-ink">{fmt(r[c], c)}</Text>} />
            ))}
          </View>
        ) : null}

        <View>
          <Band>Tell me when 1 dollar is</Band>
          {canAlert ? (
            <View className="gap-3 px-5 pt-4">
              <Tabs value={dir} options={DIRS} onChange={setDir} />
              <View className="justify-center">
                <TextInput
                  className={`${inputClass} pl-10`}
                  keyboardType="decimal-pad"
                  value={level}
                  onChangeText={(v) => /^\d{0,9}(\.\d{0,4})?$/.test(v) && setLevel(v)}
                  placeholder={now ? now.toFixed(2) : '0.00'}
                  placeholderTextColor={muted}
                  accessibilityLabel="Alert rate"
                />
                <Text pointerEvents="none" className="absolute left-4 font-sans-semibold text-base text-muted">{currencySymbol(cur)}</Text>
              </View>
              <ErrorText>{err}</ErrorText>
            </View>
          ) : (
            <Row icon={<IconTile name="currency" size={44} />} href="/me" title="Pick your home currency" sub="Then set rate alerts" trail={<Ico name="chevron" className="text-muted" />} />
          )}
        </View>

        <View>
          <Band>My alerts</Band>
          {alerts.data?.alerts.length ? (
            alerts.data.alerts.map((a) => (
              <Row
                key={a.id}
                icon={<IconTile name="bell" size={44} tone={a.firedAt ? 'neutral' : 'brand'} />}
                title={a.above != null ? `Above ${fmt(a.above, a.currency)}` : `Below ${fmt(a.below ?? 0, a.currency)}`}
                sub={a.firedAt ? 'Sent' : 'Watching'}
                trail={
                  <Pressable accessibilityRole="button" accessibilityLabel="Remove alert" onPress={() => remove(a.id)} className="-mr-2 size-12 items-center justify-center rounded-full active:bg-surface-2">
                    <Ico name="remove" className="text-muted" />
                  </Pressable>
                }
              />
            ))
          ) : (
            <Empty kinko>{profile ? 'No alerts yet' : 'Open your account to set alerts'}</Empty>
          )}
        </View>

        <View className="px-5">
          <CoinGeckoNote />
        </View>
      </ScrollView>
    </Screen>
  )
}
