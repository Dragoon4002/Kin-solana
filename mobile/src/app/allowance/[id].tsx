import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { Text, View } from 'react-native'
import { Bar, Done, Loading, MoneyInput, Pad, WhoAvatar, dateLabel, localParts, useAction, useMe, useWho } from '../../components/programs/kit'
import { Band, Button, Card, Chip, Delivered, ErrorText, Ico, Row, Screen, Sheet } from '../../components/ui'
import { toAddress, type Address } from '../../lib/chain/chain'
import { humanError } from '../../lib/chain/errors'
import { formatMoney, fromLocal, toDollars } from '../../lib/chain/money'
import { accrued, expiryAfter, getStream, listEscrows, nowSec, same, vestedAt, ZERO, type Escrow, type Stream } from '../../lib/chain/programs'
import { approveEscrow, cancelStream, createEscrow, releaseEscrow, withdrawStream } from '../../lib/chain/tx'
import { api, recordPayment } from '../../lib/social/contacts'
import { daysSince, fxStats, local, useRateHistory, useRates } from '../../lib/rates'
import { usePrivate } from '../../lib/ui/privacy'

export default function AllowanceDetail() {
  useRates()
  const id = toAddress(useLocalSearchParams<{ id: string }>().id)
  const me = useMe()
  const [closed, setClosed] = useState('')
  // Parent's screen notices an emergency ask without a refresh.
  const q = useQuery({
    queryKey: ['stream', id, me],
    queryFn: async () => {
      const s = await getStream(id!)
      const { escrows, pinged } = await listEscrows(me!, 'reserve')
      const reserve = escrows.find((e) => !e.settled && same(e.from, s.payer) && same(e.to, s.payee))
      return { s, reserve, asked: reserve ? (pinged.get(reserve.id) ?? 0) > 0 : false }
    },
    enabled: !!id && !!me && !closed,
    refetchInterval: 8000,
  })
  const hist = useRateHistory(q.data ? daysSince(q.data.s.start) : 0)

  // Fully paid or stopped allowances close, so they can't be read again.
  if (closed) {
    return (
      <Screen footer={<Button title="Done" onPress={() => router.replace('/allowance')} />}>
        <Delivered title="All set" subtitle={closed} />
      </Screen>
    )
  }
  const missing = <Screen title="Allowance" back="/allowance"><ErrorText>We couldn&apos;t find this allowance.</ErrorText></Screen>
  if (!id) return missing
  if (!q.data) return <Screen title="Allowance" back="/allowance">{q.error ? <ErrorText>{humanError(q.error)}</ErrorText> : <Loading />}</Screen>
  const { s, reserve, asked } = q.data
  if (s.payer === ZERO || !(same(s.payer, me) || same(s.payee, me))) return missing
  const isPayer = same(s.payer, me)
  const other = isPayer ? s.payee : s.payer
  const reload = () => void q.refetch()
  const fx = hist.data && hist.data.length > 1 ? fxStats(hist.data, toDollars(s.amount)) : null

  return (
    <Screen title="Live allowance" back="/allowance" wide footer={<Actions s={s} isPayer={isPayer} onDone={reload} onClosed={setClosed} />}>
      <Ticker s={s} isPayer={isPayer} />
      <View>
        <Band>Details</Band>
        <Row icon={<WhoAvatar a={other} size={40} />} title={<WhoText a={other} me={me} cls="font-sans-semibold text-base text-ink" />} sub={isPayer ? 'Gets this allowance' : 'Sends you this allowance'} />
        <Row title="Total" trail={<Text className="font-display text-2xl text-ink">{formatMoney(s.amount)}</Text>} />
        {fx ? <Row title="Total when set up" sub={`Worth ${local(Math.abs(fx.gain))} ${fx.gain >= 0 ? 'more' : 'less'} today · Data by CoinGecko`} trail={local(fx.first * toDollars(s.amount))} /> : null}
        {nowSec() < s.start ? <Row title="Starts" trail={dateLabel(s.start)} /> : null}
        <Row title={nowSec() < s.end ? 'Grows until' : 'Ended'} trail={dateLabel(s.end)} />
      </View>
      <Pad className="gap-4">
        <Emergency s={s} me={me} reserve={reserve} asked={asked} isPayer={isPayer} onDone={reload} />
      </Pad>
    </Screen>
  )
}

const WhoText = ({ a, me, cls }: { a: Address; me?: Address; cls: string }) => <Text className={cls}>{useWho(a, me)}</Text>

/** Ready-to-collect amount, re-rendered 5×/s so the extra digits visibly tick. */
function Ticker({ s, isPayer }: { s: Stream; isPayer: boolean }) {
  const hidden = usePrivate()
  const [t, setT] = useState(() => Date.now() / 1000)
  useEffect(() => {
    const i = setInterval(() => setT(Date.now() / 1000), 200)
    return () => clearInterval(i)
  }, [])
  const vested = vestedAt(s, t)
  const p = localParts(Math.max(0, vested - Number(s.withdrawn)))
  const live = t < s.end
  return (
    <View className="items-center gap-4 px-5 pb-4 pt-2">
      <Chip tone={live ? 'good' : 'muted'}>{`${live ? '● ' : ''}${isPayer ? 'Ready for them to collect' : 'Ready for you to collect'}`}</Chip>
      <View className="flex-row items-start">
        <Text className="font-display text-7xl leading-none tracking-tight text-ink" style={{ fontVariant: ['tabular-nums'] }}>{hidden ? '••••' : p.main}</Text>
        {live && !hidden ? <Text className="ml-1 font-sans-medium text-base text-muted" style={{ fontVariant: ['tabular-nums'] }}>{p.tail}</Text> : null}
      </View>
      <Bar value={vested / Number(s.amount)} />
      <Text className="font-sans text-sm text-muted">{t < s.start ? `Starts ${dateLabel(s.start)}` : live ? 'Grows every second' : 'All paid out'}</Text>
    </View>
  )
}

function Actions({ s, isPayer, onDone, onClosed }: { s: Stream; isPayer: boolean; onDone: () => void; onClosed: (msg: string) => void }) {
  const { busy, error, run } = useAction()
  const [confirm, setConfirm] = useState(false)
  const [done, setDone] = useState('')
  const [split, setSplit] = useState({ keep: 0n, back: 0n })
  const open = s.withdrawn < s.amount
  const live = nowSec() < s.end

  async function collect() {
    const amt = accrued(s)
    const finished = nowSec() >= s.end
    if (!(await run(() => withdrawStream(s.id)))) return
    if (finished) return onClosed(`${formatMoney(amt)} added to your balance. This allowance is all paid out.`)
    setDone(`${formatMoney(amt)} added to your balance`)
    onDone()
  }

  function askStop() {
    const keep = accrued(s)
    setSplit({ keep, back: s.amount - s.withdrawn - keep })
    setConfirm(true)
  }

  async function stop() {
    const ok = await run(() => cancelStream(s.id))
    setConfirm(false)
    if (!ok) return
    void recordPayment(s.payee, split.keep)
    onClosed(`Stopped. ${formatMoney(split.back)} is back in your balance.`)
  }

  if (!done && !error && !open) return null
  return (
    <>
      {done ? <Done>{done}</Done> : null}
      <ErrorText>{!confirm ? error : null}</ErrorText>
      {!isPayer && open && nowSec() >= s.start ? <Button title="Collect" onPress={collect} busy={busy} /> : null}
      {isPayer && open && live ? <Button title="Stop allowance" kind="ghost" onPress={askStop} disabled={busy} /> : null}
      <Sheet open={confirm} onClose={() => !busy && setConfirm(false)}>
        <Text className="font-sans-bold text-xl text-ink">Stop this allowance?</Text>
        <Text className="font-sans text-base text-muted">
          They keep {formatMoney(split.keep)} they&apos;ve already got. You get {formatMoney(split.back)} back, right away.
        </Text>
        <ErrorText>{error}</ErrorText>
        <Button title={`Stop and get ${formatMoney(split.back)} back`} onPress={stop} busy={busy} />
        <Button title="Keep it going" kind="ghost" onPress={() => setConfirm(false)} disabled={busy} />
      </Sheet>
    </>
  )
}

/** Emergency reserve: parent sets money aside; kid asks; parent sends with one approval. */
function Emergency({ s, me, reserve, asked, isPayer, onDone }: { s: Stream; me?: Address; reserve?: Escrow; asked: boolean; isPayer: boolean; onDone: () => void }) {
  const { busy, error, run } = useAction()
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const kid = useWho(s.payee, me)
  const parent = useWho(s.payer, me)

  async function setAside() {
    const value = fromLocal(amount)
    if (!value) return
    if (await run(() => createEscrow({ amount: value, to: s.payee, approver: me, expiresAt: expiryAfter(nowSec()) }))) {
      setAmount('')
      onDone()
    }
  }

  async function ask() {
    // ponytail: the ask goes as a chat message (no onchain ask yet); add one if the program gets it.
    if (await run(() => api('/api/messages', 'POST', { to: s.payer, body: `I need the emergency fund (${formatMoney(reserve!.amount)}).` }))) {
      setNote('asked')
      onDone()
    }
  }

  async function sendNow() {
    const ok = await run(async () => {
      if (!reserve!.approved) await approveEscrow(reserve!.id)
      return releaseEscrow(reserve!.id)
    })
    if (ok) {
      void recordPayment(s.payee, reserve!.amount)
      setNote('sent')
      onDone()
    }
  }

  if (note === 'sent') return <Done>Emergency money delivered</Done>
  const head = (text: string, big = false) => (
    <View className="flex-row items-center gap-2">
      <Ico name="emergency" />
      <Text className={`flex-1 ${big ? 'font-sans-bold text-lg' : 'font-sans-semibold text-base'} text-ink`}>{text}</Text>
    </View>
  )

  if (isPayer && !reserve) {
    return (
      <Card className="gap-3">
        <View className="gap-1">
          {head('Emergency fund')}
          <Text className="font-sans text-sm text-muted">Put some aside that {kid} can ask for in a pinch. You send it in one tap. Unused, it comes back to you in 30 days.</Text>
        </View>
        <MoneyInput label="Amount" value={amount} onChange={setAmount} />
        <ErrorText>{error}</ErrorText>
        <Button title="Set aside" kind="soft" onPress={setAside} busy={busy} disabled={!Number(amount)} />
      </Card>
    )
  }
  if (!reserve) return null

  if (isPayer) {
    return (
      <Card className={`gap-3 ${asked ? 'border-brand bg-brand-soft' : ''}`}>
        {asked ? head(`${kid} needs help`, true) : head('Emergency fund')}
        <Text className="font-sans text-sm text-muted">
          {asked ? 'They asked for the emergency fund.' : `${formatMoney(reserve.amount)} held safely. ${kid} can ask for it any time.`}
        </Text>
        <ErrorText>{error}</ErrorText>
        <Button title={`Send ${formatMoney(reserve.amount)} now`} kind={asked ? 'primary' : 'soft'} onPress={sendNow} busy={busy} />
      </Card>
    )
  }

  const waiting = asked || note === 'asked'
  return (
    <Card className="gap-3">
      {head(`${formatMoney(reserve.amount)} emergency fund`)}
      {waiting ? (
        <View className="rounded-2xl bg-warn-soft px-4 py-3">
          <Text className="font-sans-medium text-sm text-warn">{parent} has been asked. It arrives the moment they tap send.</Text>
        </View>
      ) : (
        <Text className="font-sans text-sm text-muted">Only for real emergencies. {parent} gets a nudge and sends it with one tap.</Text>
      )}
      <ErrorText>{error}</ErrorText>
      {!waiting ? <Button title="I need it now" onPress={ask} busy={busy} /> : null}
    </Card>
  )
}
