import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { Choice, EmptyState, ListScreen, Loading, MoneyInput, Pad, WhoAvatar, useAction, useMe, useNow, useWho } from '../../components/programs/kit'
import { Amount, Band, Button, Card, Chip, CoinGeckoNote, ErrorText, Field, Row, Screen } from '../../components/ui'
import type { Address } from '../../lib/chain/chain'
import { humanError } from '../../lib/chain/errors'
import { formatMoney, fromLocal } from '../../lib/chain/money'
import { resolveName } from '../../lib/chain/names'
import { listStreams, nowSec, same, type Stream } from '../../lib/chain/programs'
import { createStream } from '../../lib/chain/tx'
import { recordPayment } from '../../lib/social/contacts'
import { useRates } from '../../lib/rates'

const DAY = 86_400
const LENGTHS = [
  { value: 7 * DAY, label: '1 week' },
  { value: 30 * DAY, label: '1 month' },
  { value: 90 * DAY, label: '3 months' },
]

export default function Allowances() {
  useRates()
  const me = useMe()
  const [creating, setCreating] = useState(false)
  const q = useQuery({ queryKey: ['streams', me], queryFn: () => listStreams(me!), enabled: !!me })

  if (creating) return <NewAllowance onCancel={() => setCreating(false)} />
  const giving = q.data?.filter((s) => same(s.payer, me)) ?? []
  const getting = q.data?.filter((s) => same(s.payee, me)) ?? []

  return (
    <ListScreen title="Live allowance" back="/home" refreshing={q.isRefetching} onRefresh={() => q.refetch()} footer={<Button title="Start an allowance" onPress={() => setCreating(true)} />}>
      <Pad className="gap-4">
        <Text className="font-sans text-base text-muted">Money that grows in their balance every second. Stop it any time.</Text>
        <ErrorText>{q.error ? humanError(q.error) : null}</ErrorText>
        {q.isPending && !!me ? <Loading /> : null}
        {q.data && !q.data.length ? <EmptyState icon="allowance" title="No allowances yet" sub="Start one for your kid studying abroad. They watch it grow, live." /> : null}
      </Pad>
      {([['You give', giving], ['You get', getting]] as const).map(([label, list]) =>
        list.length ? (
          <View key={label}>
            <Band>{label}</Band>
            {list.map((s) => <StreamRow key={s.id} s={s} me={me} />)}
          </View>
        ) : null,
      )}
      <Pad>
        <CoinGeckoNote />
      </Pad>
    </ListScreen>
  )
}

function StreamRow({ s, me }: { s: Stream; me?: Address }) {
  const now = useNow(30_000)
  const other = same(s.payer, me) ? s.payee : s.payer
  const who = useWho(other, me)
  const live = now < s.end
  return (
    <Row
      href={`/allowance/${s.id}`}
      icon={<WhoAvatar a={other} size={44} />}
      title={who}
      sub={<Chip tone={live ? 'good' : 'muted'}>{live ? '● Growing now' : 'Finished'}</Chip>}
      trail={<Text className="font-display text-2xl text-ink">{formatMoney(s.amount)}</Text>}
    />
  )
}

function NewAllowance({ onCancel }: { onCancel: () => void }) {
  const me = useMe()
  const [name, setName] = useState('')
  const [monthly, setMonthly] = useState('')
  const [length, setLength] = useState(30 * DAY)
  const { busy, error, run } = useAction()
  const [err, setErr] = useState('')

  const perMonth = Number(monthly) > 0 ? fromLocal(monthly) : 0n
  const total = (perMonth * BigInt(length)) / BigInt(30 * DAY)
  const perDay = total / BigInt(length / DAY)
  const handle = name.trim().replace(/^@/, '')

  async function start() {
    setErr('')
    const to = await resolveName(handle).catch(() => null)
    if (!to) return setErr(`We couldn't find @${handle} on Kin.`)
    if (same(to, me)) return setErr("That's you. Pick someone else.")
    const r = await run(() => createStream(to, total, nowSec() + length))
    if (!r) return
    void recordPayment(to, total)
    router.replace(`/allowance/${r.id}`)
  }

  return (
    <Screen
      title="New allowance"
      action={
        <Pressable onPress={onCancel} disabled={busy} accessibilityRole="button" className="h-11 justify-center px-2">
          <Text className="font-sans text-base text-muted">Cancel</Text>
        </Pressable>
      }
      footer={<Button title="Start allowance" onPress={start} busy={busy} disabled={!handle || !total} />}
    >
      <Field label="Who is it for?" placeholder="@name" autoCapitalize="none" autoCorrect={false} value={name} onChangeText={setName} />
      <MoneyInput label="How much each month?" value={monthly} onChange={setMonthly} />
      <View className="gap-1.5">
        <Text className="font-sans-medium text-sm text-muted">For how long?</Text>
        <Choice options={LENGTHS} value={length} onChange={setLength} />
      </View>
      {total > 0n ? (
        <Card>
          <Text className="font-sans-semibold text-xs uppercase tracking-widest text-muted">Set aside today</Text>
          <Amount value={formatMoney(total)} size="lg" />
          <Text className="font-sans text-sm text-muted">
            About {formatMoney(perDay)} a day lands in {handle ? `@${handle}'s` : 'their'} balance, a little every second. Stop any time and get the rest back.
          </Text>
        </Card>
      ) : null}
      <ErrorText>{err || error}</ErrorText>
      <CoinGeckoNote />
    </Screen>
  )
}
