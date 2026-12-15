import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Text, View } from 'react-native'
import { Done, Loading, WhoAvatar, dateLabel, useAction, useMe, useNow, useWho } from '../../components/programs/kit'
import { Band, Button, Chip, Countdown, Delivered, ErrorText, Row, Screen, Sheet } from '../../components/ui'
import { toAddress, type Address } from '../../lib/chain/chain'
import { humanError } from '../../lib/chain/errors'
import { dueCount, getMandate, isDone, nextDue, unitOf, type Mandate } from '../../lib/chain/mandates'
import { formatMoney, toDollars } from '../../lib/chain/money'
import { same } from '../../lib/chain/programs'
import { cancelMandate, collectMandate } from '../../lib/chain/tx'
import { recordPayment } from '../../lib/social/contacts'
import { daysSince, fxStats, local, useRateHistory, useRates } from '../../lib/rates'

export default function AutopayDetail() {
  useRates()
  const id = toAddress(useLocalSearchParams<{ id: string }>().id)
  const me = useMe()
  const now = useNow(1000)
  const [closed, setClosed] = useState('')
  const q = useQuery({ queryKey: ['mandate', id], queryFn: () => getMandate(id!), enabled: !!id && !!me && !closed, refetchInterval: 8000 })
  const hist = useRateHistory(q.data ? daysSince(q.data.start) : 0)

  // Finished or stopped Autopays close onchain, so they can't be read again.
  if (closed) {
    return (
      <Screen footer={<Button title="Done" onPress={() => router.replace('/autopay')} />}>
        <Delivered title="All set" subtitle={closed} />
      </Screen>
    )
  }
  const missing = <Screen title="Autopay" back="/autopay"><ErrorText>We couldn&apos;t find this Autopay.</ErrorText></Screen>
  if (!id) return missing
  if (!q.data) return <Screen title="Autopay" back="/autopay">{q.error ? <ErrorText>{humanError(q.error)}</ErrorText> : <Loading />}</Screen>
  const m = q.data
  if (!(same(m.payer, me) || same(m.payee, me))) return missing
  const isPayer = same(m.payer, me)
  const other = isPayer ? m.payee : m.payer
  const ready = dueCount(m, now)
  const done = isDone(m)
  const fx = hist.data && hist.data.length > 1 ? fxStats(hist.data, toDollars(m.amount)) : null

  return (
    <Screen title="Autopay" back="/autopay" wide footer={<Actions m={m} ready={ready} isPayer={isPayer} onDone={() => void q.refetch()} onClosed={setClosed} />}>
      <View className="items-center gap-3 px-5 pb-4 pt-2">
        <Chip tone={done ? 'muted' : ready ? 'good' : 'brand'}>{done ? 'Finished' : ready ? 'Ready to collect' : 'On schedule'}</Chip>
        <Text className="font-display text-7xl leading-none tracking-tight text-ink" style={{ fontVariant: ['tabular-nums'] }}>{formatMoney(m.amount)}</Text>
        <Text className="font-sans text-sm text-muted">every {unitOf(m.period)} · {m.paid} of {m.periods} paid</Text>
        {!done && !ready ? (
          <View className="items-center gap-2 pt-2">
            <Text className="font-sans text-sm text-muted">Next one in</Text>
            <Countdown seconds={nextDue(m) - now} />
          </View>
        ) : null}
      </View>
      <View>
        <Band>Details</Band>
        <Row icon={<WhoAvatar a={other} size={40} />} title={<WhoText a={other} me={me} />} sub={isPayer ? 'Gets paid by you' : 'Pays you automatically'} />
        {!done ? <Row title="Next payment" trail={dateLabel(nextDue(m))} /> : null}
        {!done ? <Row title="Last payment" trail={dateLabel(m.start + m.periods * m.period)} /> : null}
        {fx ? <Row title="Each one when set up" sub={`Worth ${local(Math.abs(fx.gain))} ${fx.gain >= 0 ? 'more' : 'less'} today · Data by CoinGecko`} trail={local(fx.first * toDollars(m.amount))} /> : null}
        <Row title="Still held for this" trail={<Text className="font-display text-2xl text-ink">{formatMoney(m.amount * BigInt(m.periods - m.paid))}</Text>} />
      </View>
    </Screen>
  )
}

const WhoText = ({ a, me }: { a: Address; me?: Address }) => <Text className="font-sans-semibold text-base text-ink">{useWho(a, me)}</Text>

function Actions({ m, ready, isPayer, onDone, onClosed }: { m: Mandate; ready: number; isPayer: boolean; onDone: () => void; onClosed: (msg: string) => void }) {
  const { busy, error, run } = useAction()
  const [confirm, setConfirm] = useState(false)
  const [done, setDone] = useState('')
  const [split, setSplit] = useState({ keep: 0n, back: 0n })

  async function collect() {
    const n = dueCount(m)
    const amt = m.amount * BigInt(n)
    const last = m.paid + n >= m.periods
    if (!(await run(() => collectMandate(m.id)))) return
    if (last) return onClosed(`${formatMoney(amt)} added to your balance. This Autopay is all paid.`)
    setDone(`${formatMoney(amt)} added to your balance`)
    onDone()
  }

  function askStop() {
    const keep = m.amount * BigInt(dueCount(m))
    setSplit({ keep, back: m.amount * BigInt(m.periods - m.paid) - keep })
    setConfirm(true)
  }

  async function stop() {
    const ok = await run(() => cancelMandate(m.id))
    setConfirm(false)
    if (!ok) return
    if (split.keep) void recordPayment(m.payee, split.keep)
    onClosed(`Stopped. ${formatMoney(split.back)} is back in your balance.`)
  }

  const canCollect = !isPayer && ready > 0
  const canStop = isPayer && !isDone(m)
  if (!done && !error && !canCollect && !canStop) return null
  return (
    <>
      {done ? <Done>{done}</Done> : null}
      <ErrorText>{!confirm ? error : null}</ErrorText>
      {canCollect ? <Button title={`Collect ${formatMoney(m.amount * BigInt(ready))}`} onPress={collect} busy={busy} /> : null}
      {canStop ? <Button title="Stop Autopay" kind="ghost" onPress={askStop} disabled={busy} /> : null}
      <Sheet open={confirm} onClose={() => !busy && setConfirm(false)}>
        <Text className="font-sans-bold text-xl text-ink">Stop this Autopay?</Text>
        <Text className="font-sans text-base text-muted">
          {split.keep ? `They still get ${formatMoney(split.keep)} already due. ` : ''}You get {formatMoney(split.back)} back, right away.
        </Text>
        <ErrorText>{error}</ErrorText>
        <Button title={`Stop and get ${formatMoney(split.back)} back`} onPress={stop} busy={busy} />
        <Button title="Keep it going" kind="ghost" onPress={() => setConfirm(false)} disabled={busy} />
      </Sheet>
    </>
  )
}
