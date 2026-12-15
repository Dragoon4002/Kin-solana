import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { EmptyState, ListScreen, dateLabel, Loading, MoneyInput, Pad, WhoAvatar, useAction, useMe, useNow, useWho } from '../../components/programs/kit'
import { Amount, Band, Button, Card, Chip, ErrorText, Field, Row, Screen, Sheet } from '../../components/ui'
import type { Address } from '../../lib/chain/chain'
import { humanError } from '../../lib/chain/errors'
import { formatMoney, fromLocal, getCurrency } from '../../lib/chain/money'
import { resolveName } from '../../lib/chain/names'
import { listStreams, nowSec, same, type Stream } from '../../lib/chain/programs'
import { createStream } from '../../lib/chain/tx'
import { durationSec, pickDate, streamTotal, type Unit } from '../../lib/duration'
import { recordPayment } from '../../lib/social/contacts'
import { useRates } from '../../lib/rates'

const DAY = 86_400
const UNIT_LABEL: Record<Unit, string> = { day: 'Days', week: 'Weeks', month: 'Months', year: 'Years' }

export default function Allowances() {
  useRates()
  const me = useMe()
  const v = useLocalSearchParams<Fill>() // voice pre-fill
  const [creating, setCreating] = useState(Object.keys(v).length > 0)
  const q = useQuery({ queryKey: ['streams', me], queryFn: () => listStreams(me!), enabled: !!me })

  if (creating) return <NewAllowance v={v} onCancel={() => setCreating(false)} />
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
    </ListScreen>
  )
}

function StreamRow({ s, me }: { s: Stream; me?: Address }) {
  const now = useNow(30_000)
  const other = same(s.payer, me) ? s.payee : s.payer
  const who = useWho(other, me)
  const live = now < s.end
  const soon = now < s.start
  return (
    <Row
      href={`/allowance/${s.id}`}
      icon={<WhoAvatar a={other} size={44} />}
      title={who}
      sub={<Chip tone={soon ? 'brand' : live ? 'good' : 'muted'}>{soon ? `Starts ${dateLabel(s.start)}` : live ? '● Growing now' : 'Finished'}</Chip>}
      trail={<Text className="font-display text-2xl text-ink">{formatMoney(s.amount)}</Text>}
    />
  )
}

type Fill = { to?: string; amount?: string; every?: Unit; en?: string; fn?: string; fu?: Unit } // en = every N units, fn/fu = for how long

function NewAllowance({ v, onCancel }: { v: Fill; onCancel: () => void }) {
  const me = useMe()
  const [name, setName] = useState(v.to ?? '')
  // "500 a week" → 500 every 1 week
  const [amount, setAmount] = useState(v.amount ?? '')
  const whole = (x?: string) => (x && /^\d{1,9}$/.test(x) && Number(x) >= 1 ? x : '1')
  const [every, setEvery] = useState(whole(v.en))
  const [everyUnit, setEveryUnit] = useState<Unit>(v.every && v.every in UNIT_LABEL ? v.every : 'month')
  const [count, setCount] = useState(whole(v.fn))
  const [unit, setUnit] = useState<Unit>(v.fu && v.fu in UNIT_LABEL ? v.fu : v.every === 'week' ? 'week' : 'month')
  const [startAt, setStartAt] = useState(0) // 0 = now
  const [picking, setPicking] = useState(false)
  const [ymd, setYmd] = useState(['', '', ''])
  const { busy, error, run } = useAction()
  const [err, setErr] = useState('')

  const now = nowSec()
  const from = startAt || now
  const perEvery = Number(amount) > 0 ? fromLocal(amount) : 0n
  const interval = durationSec(every, everyUnit)
  const length = durationSec(count, unit, from)
  const sum = interval && length ? streamTotal(perEvery, length, interval) : 0n
  const tooLong = (Number(every) >= 1 && !interval) || (Number(count) >= 1 && !length) || sum === null // end past safe ints / total past the program's u64
  const total = sum ?? 0n
  const perDay = length ? total / BigInt(length / DAY) : 0n
  const picked = pickDate(ymd[0], ymd[1], ymd[2], now)
  const handle = name.trim().replace(/^@/, '')
  const choose = (t: number) => (setStartAt(t), setPicking(false))

  async function start() {
    setErr('')
    const to = await resolveName(handle).catch(() => null)
    if (!to) return setErr(`We couldn't find @${handle} on Kin.`)
    if (same(to, me)) return setErr("That's you. Pick someone else.")
    const s = startAt || nowSec()
    const r = await run(() => createStream(to, total, s + length!, s))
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
      <MoneyInput label="How much each interval?" value={amount} onChange={setAmount} hint={getCurrency() !== 'USD' && perEvery > 0n ? `≈ ${formatMoney(perEvery, 'USD')} at today's rate (Data by CoinGecko)` : undefined} />
      <UnitInput label="Every" n={every} onN={setEvery} unit={everyUnit} onUnit={setEveryUnit} />
      <UnitInput label="For how long?" n={count} onN={setCount} unit={unit} onUnit={setUnit} />
      <View className="gap-1.5">
        <Text className="font-sans-medium text-sm text-muted">Starts</Text>
        <Pressable onPress={() => setPicking(true)} accessibilityRole="button" accessibilityLabel={`Starts ${startAt ? dateLabel(startAt) : 'today'}. Change`} className="h-14 flex-row items-center justify-between rounded-2xl bg-surface px-4">
          <Text className="font-sans-semibold text-base text-ink">{startAt ? dateLabel(startAt) : 'Today'}</Text>
          <Text className="font-sans text-base text-muted">▾</Text>
        </Pressable>
      </View>
      <Sheet open={picking} onClose={() => setPicking(false)} title="Starts">
        {([['Today', 0], ['Tomorrow', now + DAY], ['Next week', now + 7 * DAY], ['Next month', now + 30 * DAY]] as const).map(([label, t]) => (
          <Pressable key={label} onPress={() => choose(t)} accessibilityRole="button" className="min-h-14 justify-center rounded-2xl px-4 active:bg-surface-2">
            <Text className="font-sans-semibold text-base text-ink">{label}</Text>
          </Pressable>
        ))}
        <Text className="mt-2 font-sans-medium text-sm text-muted">Or pick a date</Text>
        <View className="flex-row gap-2">
          {(['Day', 'Month', 'Year'] as const).map((l, i) => (
            <View key={l} className={i === 2 ? 'flex-[1.4]' : 'flex-1'}>
              <Field accessibilityLabel={l} placeholder={['DD', 'MM', 'YYYY'][i]} keyboardType="number-pad" maxLength={i === 2 ? 4 : 2} value={ymd[i]} onChangeText={(t) => setYmd(ymd.map((x, j) => (j === i ? t.replace(/\D/g, '') : x)))} />
            </View>
          ))}
        </View>
        {ymd[2].length === 4 && !picked ? <Text className="font-sans text-sm text-bad">Pick today or a later date.</Text> : null}
        <Button title="Use this date" kind="soft" onPress={() => choose(picked === now ? 0 : picked!)} disabled={!picked} />
      </Sheet>
      {total > 0n ? (
        <Card>
          <Text className="font-sans-semibold text-xs uppercase tracking-widest text-muted">Set aside today</Text>
          <Amount value={formatMoney(total)} size="lg" />
          <Text className="font-sans text-sm text-muted">
            About {formatMoney(perDay)} a day lands in {handle ? `@${handle}'s` : 'their'} balance, a little every second{startAt ? ` from ${dateLabel(startAt)}` : ''}. Stop any time and get the rest back.
          </Text>
        </Card>
      ) : null}
      <ErrorText>{err || error || (tooLong ? "That's too long. Pick a shorter time." : null)}</ErrorText>
    </Screen>
  )
}

/** Whole number + unit dropdown (Sheet). */
function UnitInput({ label, n, onN, unit, onUnit }: { label: string; n: string; onN: (v: string) => void; unit: Unit; onUnit: (u: Unit) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <View className="gap-1.5">
      <Text className="font-sans-medium text-sm text-muted">{label}</Text>
      <View className="flex-row gap-2">
        <View className="flex-1">
          <Field accessibilityLabel={`${label} Number`} keyboardType="number-pad" placeholder="1" value={n} onChangeText={(t) => onN(t.replace(/\D/g, ''))} />
        </View>
        <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`${label} Unit: ${UNIT_LABEL[unit]}. Change`} className="h-14 flex-row items-center gap-2 rounded-2xl bg-surface px-4">
          <Text className="font-sans-semibold text-base text-ink">{UNIT_LABEL[unit]}</Text>
          <Text className="font-sans text-base text-muted">▾</Text>
        </Pressable>
      </View>
      <Sheet open={open} onClose={() => setOpen(false)} title={label}>
        {(Object.keys(UNIT_LABEL) as Unit[]).map((u) => (
          <Pressable key={u} onPress={() => (onUnit(u), setOpen(false))} accessibilityRole="radio" accessibilityState={{ selected: u === unit }} className={`min-h-14 justify-center rounded-2xl px-4 active:bg-surface-2 ${u === unit ? 'bg-surface-2' : ''}`}>
            <Text className="font-sans-semibold text-base text-ink">{UNIT_LABEL[u]}</Text>
          </Pressable>
        ))}
      </Sheet>
    </View>
  )
}
