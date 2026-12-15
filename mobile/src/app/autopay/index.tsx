import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { Choice, EmptyState, ListScreen, Loading, MoneyInput, Pad, WhoAvatar, dateLabel, useAction, useMe, useWho } from '../../components/programs/kit'
import { PersonPicker, type Person } from '../../components/people/PersonPicker'
import { Amount, Band, Button, Card, Chip, ErrorText, Field, Row, Screen } from '../../components/ui'
import type { Address } from '../../lib/chain/chain'
import { humanError } from '../../lib/chain/errors'
import { DAY, EVERY, dueCount, isDone, listMandates, nextDue, unitOf, type Mandate } from '../../lib/chain/mandates'
import { formatMoney, fromLocal, getCurrency } from '../../lib/chain/money'
import { same } from '../../lib/chain/programs'
import { createMandate } from '../../lib/chain/tx'
import { recordPayment } from '../../lib/social/contacts'
import { useRates } from '../../lib/rates'

const MAX_TIMES = 120

export default function Autopay() {
  useRates()
  const me = useMe()
  const v = useLocalSearchParams<Fill>() // voice pre-fill
  const [creating, setCreating] = useState(Object.keys(v).length > 0)
  const q = useQuery({ queryKey: ['mandates', me], queryFn: () => listMandates(me!), enabled: !!me })

  if (creating) return <NewAutopay v={v} onCancel={() => setCreating(false)} />
  const paying = q.data?.filter((m) => same(m.payer, me)) ?? []
  const getting = q.data?.filter((m) => same(m.payee, me)) ?? []

  return (
    <ListScreen title="Autopay" back="/explore" refreshing={q.isRefetching} onRefresh={() => q.refetch()} footer={<Button title="Set up Autopay" onPress={() => setCreating(true)} />}>
      <Pad className="gap-4">
        <Text className="font-sans text-base text-muted">Paid automatically every week or month. Set it once, stop any time.</Text>
        <ErrorText>{q.error ? humanError(q.error) : null}</ErrorText>
        {q.isPending && !!me ? <Loading /> : null}
        {q.data && !q.data.length ? <EmptyState icon="schedule" title="No Autopay yet" sub="Rent, school fees, help for home. Set it once and forget it." /> : null}
      </Pad>
      {([['You pay', paying], ['You get', getting]] as const).map(([label, list]) =>
        list.length ? (
          <View key={label}>
            <Band>{label}</Band>
            {list.map((m) => <MandateRow key={m.id} m={m} me={me} />)}
          </View>
        ) : null,
      )}
    </ListScreen>
  )
}

function MandateRow({ m, me }: { m: Mandate; me?: Address }) {
  const other = same(m.payer, me) ? m.payee : m.payer
  const who = useWho(other, me)
  const ready = dueCount(m)
  return (
    <Row
      href={`/autopay/${m.id}`}
      icon={<WhoAvatar a={other} size={44} />}
      title={who}
      sub={isDone(m) ? <Chip>Finished</Chip> : ready > 0 ? <Chip tone="good">Ready to collect</Chip> : `Next ${dateLabel(nextDue(m))}`}
      trail={
        <View className="items-end">
          <Text className="font-display text-2xl text-ink">{formatMoney(m.amount)}</Text>
          <Text className="font-sans text-xs text-muted">every {unitOf(m.period)}</Text>
        </View>
      }
    />
  )
}

type Fill = { to?: string; amount?: string; every?: string }

function NewAutopay({ v, onCancel }: { v: Fill; onCancel: () => void }) {
  const me = useMe()
  const [to, setTo] = useState<Person | null>(null)
  const [amount, setAmount] = useState(v.amount ?? '')
  const [period, setPeriod] = useState(v.every === 'week' ? 7 * DAY : 30 * DAY)
  const [times, setTimes] = useState('6')
  const { busy, error, run } = useAction()

  const each = Number(amount) > 0 ? fromLocal(amount) : 0n
  const n = Math.min(MAX_TIMES, Math.max(0, Math.floor(Number(times) || 0)))
  const total = each * BigInt(n)
  const self = !!to && same(to.address, me)
  const every = EVERY.find((e) => e.value === period)

  async function start() {
    if (!to || !total || self) return
    const r = await run(() => createMandate(to.address, each, period, n))
    if (!r) return
    void recordPayment(to.address, total)
    router.replace(`/autopay/${r.id}`)
  }

  return (
    <Screen
      title="New Autopay"
      action={
        <Pressable onPress={onCancel} disabled={busy} accessibilityRole="button" className="h-11 justify-center px-2">
          <Text className="font-sans text-base text-muted">Cancel</Text>
        </Pressable>
      }
      footer={<Button title="Start Autopay" onPress={start} busy={busy} disabled={!to || !total || self} />}
    >
      <PersonPicker label="Who gets paid?" onPick={setTo} initial={v.to} />
      <MoneyInput label="How much each time?" value={amount} onChange={setAmount} hint={getCurrency() !== 'USD' && each > 0n ? `≈ ${formatMoney(each, 'USD')} at today's rate (Data by CoinGecko)` : undefined} />
      <View className="gap-1.5">
        <Text className="font-sans-medium text-sm text-muted">How often?</Text>
        <Choice options={EVERY} value={period} onChange={setPeriod} />
      </View>
      <Field label="How many times?" hint={`Up to ${MAX_TIMES}`} keyboardType="number-pad" value={times} onChangeText={(v) => setTimes(v.replace(/\D/g, ''))} />
      {total > 0n ? (
        <Card>
          <Text className="font-sans-semibold text-xs uppercase tracking-widest text-muted">Set aside today</Text>
          <Amount value={formatMoney(total)} size="lg" />
          <Text className="font-sans text-sm text-muted">
            Pay {to?.name ? `@${to.name}` : 'them'} {formatMoney(each)} every {unitOf(period)}, {n} time{n > 1 ? 's' : ''}. The first one is ready in {every?.wait}. Stop any time and get the rest back.
          </Text>
        </Card>
      ) : null}
      <ErrorText>{self ? "That's you. Pick someone else." : error}</ErrorText>
    </Screen>
  )
}
