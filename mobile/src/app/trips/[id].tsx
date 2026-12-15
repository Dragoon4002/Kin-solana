import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Pressable, ScrollView, Text, View } from 'react-native'
import { ListScreen, Loading, Pad } from '../../components/programs/kit'
import { PersonPicker, type Person } from '../../components/people/PersonPicker'
import { Avatar, Band, Button, Chip, ErrorText, Field, Ico, IconTile, Row, Screen, Sheet, Tabs } from '../../components/ui'
import { isUnlocked, useAccount } from '../../lib/chain/account'
import type { Address } from '../../lib/chain/chain'
import { humanError } from '../../lib/chain/errors'
import { FX, formatMoney, fromLocal, getCurrency } from '../../lib/chain/money'
import { sendDollars } from '../../lib/chain/tx'
import { useRates } from '../../lib/rates'
import { recordPayment, registerMe } from '../../lib/social/contacts'
import { canRemind } from '../../lib/social/reminders'
import { balances, settleUp, shares, type Transfer } from '../../lib/social/split'
import {
  addExpense, addTripMember, getTrip, pendingSettlements, remindTrip, removeExpense, settleTrip, syncSettlements,
  type ExpenseOrig, type TripExpense,
} from '../../lib/social/trips'
import { CATEGORIES, type CategoryId } from '../../lib/ui/categories'

// Web app/src/app/trips/[id]: expenses, balances, settle up (fewest payments, each a normal USDC send, then recorded).
// Expenses can be typed in any currency CoinGecko rates cover; converted to dollars at the live rate, original kept.
// ponytail: no "settle by" date here (web has it; needs a date picker).

type Tab = 'expenses' | 'balances' | 'settle'
const TABS = [['expenses', 'Expenses'], ['balances', 'Balances'], ['settle', 'Settle up']] as const
const AMOUNT_RE = /^\d{0,9}(\.\d{0,2})?$/
const catOf = (id: string) => CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[CATEGORIES.length - 1]
const shortDate = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
const fmt = (amount: string, currency: string) => new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(Number(amount))
/** What was typed ("₹1,250.00") for multi-currency expenses, else the dollar amount in my currency. */
const shown = (e: TripExpense) => (e.origAmount && e.origCurrency ? fmt(e.origAmount, e.origCurrency) : formatMoney(BigInt(e.amount)))

export default function TripScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { profile, canRead } = useAccount()
  const me = profile?.address
  const qc = useQueryClient()
  // Friends add costs and pay from their phones: poll, but only with a read session (never prompts the wallet).
  const q = useQuery({
    queryKey: ['trip', id, me],
    queryFn: async () => {
      await syncSettlements(id)
      const trip = await getTrip(id).catch((e: Error) => (/ 404$/.test(e.message) ? null : Promise.reject(e))) // non-members get 404
      // Members see what I owe in my currency: resync it if the server's copy is stale (read session, no prompt).
      if (trip && trip.members.find((m) => m.address === me)?.currency !== getCurrency()) void registerMe()
      return { trip, pending: pendingSettlements(id, me!) }
    },
    enabled: canRead && !!me && !!id,
    refetchInterval: 10_000,
  })
  const [tab, setTab] = useState<Tab>('expenses')
  const [adding, setAdding] = useState(false)
  const [sheet, setSheet] = useState<'member' | TripExpense | null>(null)
  const [err, setErr] = useState('')
  const [progress, setProgress] = useState('')
  const [paidTo, setPaidTo] = useState<string[]>([])
  const [nudged, setNudged] = useState<string[]>([])
  const reload = () => void q.refetch()
  useRates() // live FX for members' currencies

  const trip = q.data?.trip
  if (!trip || !me)
    return (
      <Screen title="Trip" back="/trips">
        {q.error ? <ErrorText>We couldn&apos;t open this trip right now. Try again soon.</ErrorText> : q.data ? <ErrorText>We couldn&apos;t find this trip.</ErrorText> : <Loading />}
      </Screen>
    )

  const members = [...trip.members].sort((a, b) => Number(b.address === me) - Number(a.address === me))
  /** " · AED 53.00" in that member's own currency when it isn't mine. */
  const theirs = (a: string, units: bigint) => {
    const c = members.find((m) => m.address === a)?.currency
    return c && c !== getCurrency() ? ` · ${formatMoney(units, c)}` : ''
  }
  const nameOf = (a: string) => (a === me ? 'You' : `@${members.find((m) => m.address === a)?.name || 'friend'}`)
  const settlements = [...q.data!.pending.filter((p) => !trip.settlements.some((s) => s.hash === p.hash)), ...trip.settlements]
  const bal = balances(
    members.map((m) => m.address),
    trip.expenses.map((e) => ({ payer: e.payer, amount: BigInt(e.amount), participants: e.participants })),
    settlements.map((s) => ({ from: s.from, to: s.to, amount: BigInt(s.amount) })),
  )
  const plan = settleUp(bal)
  const mine = plan.filter((t) => t.from === me)

  /** Run a server write, then reload; human error on failure. */
  async function write(fn: () => Promise<unknown>) {
    setSheet(null)
    setErr('')
    try {
      await fn()
      reload()
    } catch (x) {
      setErr(humanError(x))
    }
  }

  async function remind(from: Address) {
    setErr('')
    setNudged((n) => [...n, from])
    try {
      await remindTrip(id, from)
    } catch (x) {
      if (String(x).includes('429')) return // reminded recently: keep "Reminded"
      setNudged((n) => n.filter((y) => y !== from))
      setErr(humanError(x))
    }
  }

  /** Pay each transfer in turn (a normal dollar send), record it on the trip; stop at the first failure. */
  async function pay(list: Transfer[]) {
    setErr('')
    for (const [i, t] of list.entries()) {
      const to = t.to as Address
      const step = list.length > 1 ? ` ${i + 1} of ${list.length}` : ''
      setProgress(isUnlocked() ? `Paying ${nameOf(to)}…${step}` : 'Confirm in the pop-up…')
      try {
        const hash = await sendDollars(to, t.amount)
        setProgress(`Updating the trip…${step}`)
        await settleTrip(id, to, t.amount, hash)
        void recordPayment(to, t.amount, hash)
        setPaidTo((p) => [...p, `${to}:${t.amount}`])
      } catch (x) {
        setErr(humanError(x))
        break
      }
    }
    setProgress('')
    qc.invalidateQueries({ queryKey: ['balance'] })
    reload()
  }

  if (adding)
    return (
      <AddExpense
        members={members}
        me={me}
        nameOf={nameOf}
        onClose={() => setAdding(false)}
        onAdd={(e) => (setAdding(false), write(() => addExpense(id, e)))}
      />
    )

  const open = sheet && typeof sheet === 'object' ? sheet : null

  return (
    <ListScreen
      title={trip.name}
      back="/trips"
      credit={members.some((m) => (m.currency ?? 'USD') !== 'USD') || getCurrency() !== 'USD'}
      refreshing={q.isRefetching}
      onRefresh={reload}
      footer={tab === 'expenses' ? <Button title="Add expense" onPress={() => setAdding(true)} /> : undefined}
    >
      <Pad className="flex-row items-center gap-3">
        <Text className="flex-1 font-sans text-sm text-muted">{members.length} people</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Add someone" onPress={() => setSheet('member')} className="size-11 items-center justify-center rounded-full bg-surface-2 active:scale-95">
          <Ico name="invite" />
        </Pressable>
      </Pad>
      <Pad>
        <Tabs value={tab} options={TABS} onChange={setTab} />
      </Pad>
      {err ? <Pad><ErrorText>{err}</ErrorText></Pad> : null}

      {tab === 'expenses' ? (
        <View>
          {!trip.expenses.length ? <Pad><Text className="py-10 text-center font-sans text-base text-muted">No costs yet. Add what you spend; we&apos;ll work out who owes whom.</Text></Pad> : null}
          {trip.expenses.map((e) => {
            const cat = catOf(e.category)
            const my = shares(BigInt(e.amount), e.participants).get(me) ?? 0n
            return (
              <Row
                key={e.id}
                onPress={() => setSheet(e)}
                icon={<IconTile name={cat.icon} />}
                title={e.note || cat.label}
                sub={`${nameOf(e.payer)} paid ${shown(e)} · ${e.participants.length} ${e.participants.length === 1 ? 'way' : 'ways'}`}
                trail={
                  <View className="items-end">
                    <Text className="font-sans text-xs text-muted">Your share</Text>
                    <Text className="font-sans-semibold text-sm text-ink">{my ? formatMoney(my) : '—'}</Text>
                  </View>
                }
              />
            )
          })}
        </View>
      ) : null}

      {tab === 'balances' ? (
        <View>
          {members.map((m) => {
            const v = bal.get(m.address) ?? 0n
            return (
              <Row
                key={m.address}
                icon={<Avatar name={m.name} />}
                title={nameOf(m.address)}
                sub={v > 0n ? `Gets back${theirs(m.address, v)}` : v < 0n ? `Owes${theirs(m.address, -v)}` : 'All square'}
                trail={<Text className={`font-display text-2xl ${v > 0n ? 'text-good' : v < 0n ? 'text-bad' : 'text-muted'}`}>{formatMoney(v < 0n ? -v : v)}</Text>}
              />
            )
          })}
        </View>
      ) : null}

      {tab === 'settle' ? (
        <View>
          {!plan.length ? (
            <Pad className="items-center gap-2 py-8">
              <IconTile name="celebrate" size={56} tone="brand" />
              <Text className="font-display text-3xl text-ink">All settled</Text>
              <Text className="font-sans text-sm text-muted">{trip.expenses.length ? 'Nobody owes anybody.' : 'Add a cost first, then settle here.'}</Text>
            </Pad>
          ) : (
            <>
              {mine.length ? (
                <Pad className="gap-2 pb-2">
                  <Button title={`Pay all I owe (${mine.length})`} onPress={() => pay(mine)} busy={!!progress} />
                  {progress ? <Text accessibilityLiveRegion="polite" className="text-center font-sans text-sm text-muted">{progress}</Text> : null}
                </Pad>
              ) : null}
              {plan.map((t) => (
                <Row
                  key={`${t.from}-${t.to}`}
                  icon={<Avatar name={members.find((m) => m.address === t.from)?.name} />}
                  title={`${nameOf(t.from)} ${t.from === me ? 'pay' : 'pays'} ${nameOf(t.to)}`}
                  sub={`${formatMoney(t.amount)}${theirs(t.from === me ? t.to : t.from, t.amount)}${t.from === me ? '' : ` · waiting for ${nameOf(t.from)}`}`}
                  trail={
                    t.to === me ? (
                      !nudged.includes(t.from) && canRemind(trip.reminders.find((r) => r.from === t.from && r.to === me)?.at) ? (
                        <Pill label="Remind" onPress={() => remind(t.from as Address)} />
                      ) : (
                        <Chip>Reminded ✓</Chip>
                      )
                    ) : t.from === me ? (
                      paidTo.includes(`${t.to}:${t.amount}`) ? <Chip tone="good">Paid ✓</Chip> : <Pill brand label="Pay" disabled={!!progress} onPress={() => pay([t])} />
                    ) : undefined
                  }
                />
              ))}
            </>
          )}
          {settlements.length ? (
            <>
              <Band>Settled</Band>
              {settlements.map((s) => (
                <Row
                  key={s.hash}
                  href={`/details/${s.hash}`}
                  icon={<Avatar name={members.find((m) => m.address === s.from)?.name} />}
                  title={`${nameOf(s.from)} paid ${nameOf(s.to)}`}
                  sub={shortDate(s.at)}
                  trail={<Text className="font-sans-semibold text-sm text-ink">{formatMoney(BigInt(s.amount))} ✓</Text>}
                />
              ))}
            </>
          ) : null}
        </View>
      ) : null}

      <Sheet open={sheet === 'member'} onClose={() => setSheet(null)} title="Add someone to the trip">
        <PersonPicker label="Who's joining?" onPick={(p) => p?.name && write(() => addTripMember(id, p.address))} exclude={new Set(members.map((m) => m.name))} />
      </Sheet>
      <Sheet open={!!open} onClose={() => setSheet(null)} title="Expense">
        {open ? <ExpenseDetail e={open} me={me} members={members} nameOf={nameOf} onRemove={() => write(() => removeExpense(id, open.id))} /> : null}
      </Sheet>
    </ListScreen>
  )
}

function Pill({ label, onPress, brand, disabled }: { label: string; onPress: () => void; brand?: boolean; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      className={`h-11 justify-center rounded-full px-5 active:scale-95 ${disabled ? 'opacity-40' : ''} ${brand ? 'bg-brand' : 'bg-brand-soft'}`}
    >
      <Text className={`font-sans-semibold text-sm ${brand ? 'text-brand-ink' : 'text-brand'}`}>{label}</Text>
    </Pressable>
  )
}

function ExpenseDetail({ e, me, members, nameOf, onRemove }: { e: TripExpense; me: Address; members: Person[]; nameOf: (a: string) => string; onRemove: () => void }) {
  const cat = catOf(e.category)
  return (
    <View className="gap-3">
      <View className="flex-row items-center gap-3">
        <IconTile name={cat.icon} />
        <View className="min-w-0 flex-1">
          <Text numberOfLines={1} className="font-sans-bold text-lg text-ink">{e.note || cat.label}</Text>
          <Text className="font-sans text-sm text-muted">{nameOf(e.payer)} paid · {shortDate(e.at)}</Text>
        </View>
        <Text className="font-display text-3xl text-ink">{formatMoney(BigInt(e.amount))}</Text>
      </View>
      {e.origAmount && e.origCurrency && e.rate ? (
        <View className="gap-0.5">
          <Text className="font-sans text-sm text-muted">
            Entered as {fmt(e.origAmount, e.origCurrency)} at {fmt(String(e.rate), e.origCurrency)} per $1 = {formatMoney(BigInt(e.amount), 'USD')} USDC
          </Text>
        </View>
      ) : null}
      {[...shares(BigInt(e.amount), e.participants)].map(([a, v]) => (
        <View key={a} className="min-h-11 flex-row items-center gap-3">
          <Avatar name={members.find((m) => m.address === a)?.name} size={32} />
          <Text className="flex-1 font-sans-medium text-base text-ink">{nameOf(a)}</Text>
          <Text className="font-sans text-base text-muted">{formatMoney(v)}</Text>
        </View>
      ))}
      {e.by === me ? <Button kind="ghost" title="Remove expense" onPress={onRemove} /> : null}
    </View>
  )
}

type NewExpense = { payer: Address; amount: bigint; participants: Address[]; note: string; category: CategoryId; orig: ExpenseOrig }

/** Amount in any rated currency (default mine), who paid, split between, note + category. */
function AddExpense({ members, me, nameOf, onAdd, onClose }: {
  members: Person[]; me: Address; nameOf: (a: string) => string; onAdd: (e: NewExpense) => void; onClose: () => void
}) {
  const rates = useRates() // fresh rates land in FX
  const [currency, setCurrency] = useState(getCurrency)
  const [amount, setAmount] = useState('')
  const [payer, setPayer] = useState<Address>(me)
  const [split, setSplit] = useState<Address[]>(() => members.map((m) => m.address))
  const [note, setNote] = useState('')
  const [category, setCategory] = useState<CategoryId>('food')

  const rate = FX[currency] ?? 1
  const units = Number(amount) > 0 ? fromLocal(amount, currency) : 0n
  const live = currency === 'USD' || !!rates.data // convert only at a live CoinGecko rate
  const toggle = (a: Address) => setSplit((s) => (s.includes(a) ? s.filter((x) => x !== a) : [...s, a]))
  const chip = (on: boolean) => `h-11 flex-row items-center gap-1.5 rounded-full px-4 active:scale-95 ${on ? 'bg-ink' : 'bg-surface-2'}`
  const chipText = (on: boolean) => `font-sans-semibold text-sm ${on ? 'text-bg' : 'text-muted'}`

  function add() {
    onAdd({ payer, amount: units, participants: split, note: note.trim(), category, orig: { amount: Number(amount).toFixed(2), currency, rate } })
  }

  return (
    <Screen
      title="Add expense"
      action={
        <Pressable onPress={onClose} accessibilityRole="button" className="h-11 justify-center px-2">
          <Text className="font-sans text-base text-muted">Cancel</Text>
        </Pressable>
      }
      footer={<Button title={units > 0n ? `Add ${fmt(amount, currency)}` : 'Add expense'} disabled={units <= 0n || !split.length || !live} onPress={add} />}
    >
      <Field
        label={`How much? (${currency})`}
        placeholder="0.00"
        keyboardType="decimal-pad"
        value={amount}
        onChangeText={(v) => AMOUNT_RE.test(v) && setAmount(v)}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-5" contentContainerClassName="gap-2 px-5" accessibilityRole="radiogroup" accessibilityLabel="Currency">
        {Object.keys(FX).map((c) => (
          <Pressable key={c} accessibilityRole="radio" accessibilityState={{ checked: c === currency }} onPress={() => setCurrency(c)} className={chip(c === currency)}>
            <Text className={chipText(c === currency)}>{c}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {currency !== 'USD' ? (
        <View className="gap-0.5">
          <Text className="font-sans text-sm text-muted">
            {live ? `1 USD = ${fmt(String(rate), currency)}` : 'Getting the live rate…'}
            {units > 0n ? ` · ${formatMoney(units, 'USD')} USDC` : ''}
            {units > 0n && currency !== getCurrency() ? ` · ${formatMoney(units)}` : ''}
          </Text>
        </View>
      ) : null}

      <View className="gap-2">
        <Text className="font-sans-medium text-sm text-muted">Who paid?</Text>
        <View className="flex-row flex-wrap gap-2">
          {members.map((m) => (
            <Pressable key={m.address} accessibilityRole="radio" accessibilityState={{ checked: m.address === payer }} onPress={() => setPayer(m.address)} className={chip(m.address === payer)}>
              <Text className={chipText(m.address === payer)}>{nameOf(m.address)}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View className="gap-2">
        <View className="flex-row items-center justify-between">
          <Text className="font-sans-medium text-sm text-muted">Split between</Text>
          <Pressable accessibilityRole="button" onPress={() => setSplit(split.length ? [] : members.map((m) => m.address))} className="h-11 justify-center px-2">
            <Text className="font-sans-semibold text-sm text-brand">{split.length ? 'Clear' : 'Everyone'}</Text>
          </Pressable>
        </View>
        <View className="flex-row flex-wrap gap-2">
          {members.map((m) => {
            const on = split.includes(m.address)
            return (
              <Pressable key={m.address} accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={() => toggle(m.address)} className={chip(on)}>
                <Text className={chipText(on)}>{nameOf(m.address)}</Text>
              </Pressable>
            )
          })}
        </View>
        {units > 0n && split.length ? (
          <Text accessibilityLiveRegion="polite" className="font-sans text-sm text-muted">
            {split.length === 1 ? 'One person covers it all' : `About ${formatMoney(units / BigInt(split.length))} each, ${split.length} ways`}
          </Text>
        ) : null}
      </View>

      <Field label="What was it for?" placeholder="Dinner by the beach" maxLength={80} value={note} onChangeText={setNote} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-5" contentContainerClassName="gap-2 px-5" accessibilityRole="radiogroup" accessibilityLabel="Category">
        {CATEGORIES.map((c) => (
          <Pressable key={c.id} accessibilityRole="radio" accessibilityState={{ checked: c.id === category }} onPress={() => setCategory(c.id)} className={chip(c.id === category)}>
            <Ico name={c.icon} size={18} className={c.id === category ? 'text-bg' : 'text-muted'} />
            <Text className={chipText(c.id === category)}>{c.label}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </Screen>
  )
}
