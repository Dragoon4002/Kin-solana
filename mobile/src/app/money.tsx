import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useIsFocused } from 'expo-router'
import type { ReactNode } from 'react'
import { Pressable, Text, View } from 'react-native'
import { EmptyState, ListScreen, Pad, WhoAvatar, jarMeta, useMe, useNow, useWho } from '../components/programs/kit'
import { Amount, Band, CoinGeckoNote, IconTile, Money, Row, type IconName } from '../components/ui'
import { getBalance } from '../lib/chain/activity'
import type { Address } from '../lib/chain/chain'
import { listMandates, unitOf, type Mandate } from '../lib/chain/mandates'
import { formatMoney, getCurrency } from '../lib/chain/money'
import { circlePart, escrowPart, mandatePart, potPart, streamPart, sum, type Part } from '../lib/chain/overview'
import { isJar, listCircles, listEscrows, listPots, listStreams, same, type Circle, type Escrow, type EscrowKind, type Pot, type Stream } from '../lib/chain/programs'
import { useRates } from '../lib/rates'
import { usePrivate } from '../lib/ui/privacy'

// Every place my money is. Lists use getProgramAccounts (9 per load); public devnet allows 40/10 s per method,
// so lists never poll and stay fresh 30 s. Keys shared with Home / allowance / circle screens.
const STALE = 30_000

const ESCROW: Record<EscrowKind, [string, IconName]> = {
  gift: ['Gift', 'gift'], chore: ['Chore', 'chores'], bill: ['Bill', 'bill'],
  invoice: ['Invoice', 'invoice'], reserve: ['Set aside', 'safe'], link: ['Pay link', 'link'],
}
const escrowHref = (e: Escrow) => (e.kind === 'gift' ? '/gift' : e.kind === 'chore' ? `/chores/${e.id}` : undefined)

export default function MoneyOverview() {
  useRates()
  const me = useMe()
  const focused = useIsFocused()
  const t = useNow(30_000)
  const hide = usePrivate()
  const on = !!me

  const balance = useQuery({ queryKey: ['balance', me], queryFn: () => getBalance(me!), enabled: on, refetchInterval: focused ? 6000 : false })
  const pots = useQuery({ queryKey: ['pots', me], queryFn: () => listPots(me!), enabled: on, staleTime: STALE })
  const streams = useQuery({ queryKey: ['streams', me], queryFn: () => listStreams(me!), enabled: on, staleTime: STALE })
  const circles = useQuery({ queryKey: ['circles', me], queryFn: () => listCircles(me!), enabled: on, staleTime: STALE })
  const escrows = useQuery({ queryKey: ['escrows', me], queryFn: () => listEscrows(me!).then((r) => r.escrows), enabled: on, staleTime: STALE })
  const mandates = useQuery({ queryKey: ['mandates', me], queryFn: () => listMandates(me!), enabled: on, staleTime: STALE })
  const all = [balance, pots, streams, circles, escrows, mandates]

  if (!me)
    return (
      <ListScreen title="Your money" back="/me" refreshing={false} onRefresh={() => {}}>
        <EmptyState icon="money" title="Sign in to see your money" sub="Connect your wallet from the Me tab." />
      </ListScreen>
    )

  const jars = pots.data?.filter(isJar) ?? []
  const shared = pots.data?.filter((p) => !isJar(p)) ?? []
  const held = sum([
    ...(pots.data ?? []).map((p) => potPart(p, me)),
    ...(streams.data ?? []).map((s) => streamPart(s, me, t)),
    ...(circles.data ?? []).map((c) => circlePart(c, me)),
    ...(escrows.data ?? []).map((e) => escrowPart(e, me)),
    ...(mandates.data ?? []).map((m) => mandatePart(m, me, t)),
  ])
  const wallet = balance.data ?? 0n
  const total = wallet + held.yours
  const loading = all.some((q) => q.isPending)
  const failed = all.some((q) => q.isError && q.data === undefined)
  const empty = !loading && !failed && total === 0n && held.coming === 0n
  const usd = !hide && getCurrency() !== 'USD'

  return (
    <ListScreen
      title="Your money"
      back="/me"
      refreshing={all.some((q) => q.isRefetching)}
      onRefresh={() => void Promise.all(all.map((q) => q.refetch()))}
    >
      <Pad className="gap-1 pt-2">
        <Text className="font-sans text-sm text-muted">Total yours</Text>
        {loading ? <View className="h-14 w-52 rounded-2xl bg-surface-2" /> : <Amount value={formatMoney(total)} secret />}
        {!loading && usd ? <Text className="font-sans text-sm text-muted">{formatMoney(total, 'USD')}</Text> : null}
        {!loading && !hide ? (
          <Text className="font-sans text-sm text-muted">
            In your wallet {formatMoney(wallet)} · Held in Kin {formatMoney(held.yours)}
          </Text>
        ) : null}
        {!loading && held.coming > 0n && !hide ? <Text className="font-sans text-sm text-muted">Coming to you {formatMoney(held.coming)}</Text> : null}
        {failed ? <Text className="font-sans text-sm text-muted">Some places didn&apos;t load, so the total may be low.</Text> : null}
      </Pad>

      {empty ? <EmptyState icon="money" title="Nothing here yet" sub="Money people send you shows up here." /> : null}

      <Section title="Wallet" q={balance} has>
        <Row icon={<IconTile name="money" size={44} />} title="Wallet" sub="Ready to spend" trail={<Money units={wallet} size="sm" />} />
      </Section>
      <Section title="Savings jars" q={pots} has={jars.length > 0}>
        {jars.map((p) => {
          const m = jarMeta(p.id)
          return <Row key={p.id} href={`/jars/${p.id}`} icon={<IconTile name={m.icon} size={44} />} title={m.name} sub="Yours" trail={<Money units={p.balance} size="sm" />} />
        })}
      </Section>
      <Section title="Family pots" q={pots} has={shared.length > 0}>
        {shared.map((p) => <PotRow key={p.id} p={p} me={me} />)}
      </Section>
      <Section title="Allowances" q={streams} has={!!streams.data?.length}>
        {streams.data?.map((s) => <StreamRow key={s.id} s={s} me={me} t={t} />)}
      </Section>
      <Section title="Savings circles" q={circles} has={!!circles.data?.length}>
        {circles.data?.map((c) => <CircleRow key={c.id} c={c} me={me} />)}
      </Section>
      <Section title="Held money" q={escrows} has={!!escrows.data?.length}>
        {escrows.data?.map((e) => <EscrowRow key={e.id} e={e} me={me} />)}
      </Section>
      <Section title="AutoPay" q={mandates} has={!!mandates.data?.length}>
        {mandates.data?.map((m) => <MandateRow key={m.id} m={m} me={me} t={t} />)}
      </Section>

      <Pad>
        <CoinGeckoNote />
      </Pad>
    </ListScreen>
  )
}

/** Heading + rows; skeleton while loading, tap-to-retry on failure (other sections still show). Hidden when empty. */
function Section({ title, q, has, children }: { title: string; q: UseQueryResult<unknown>; has: boolean; children: ReactNode }) {
  if (q.isPending)
    return (
      <View>
        <Band>{title}</Band>
        <View className="mx-5 h-12 rounded-2xl bg-surface-2" />
      </View>
    )
  if (q.isError && q.data === undefined)
    return (
      <View>
        <Band>{title}</Band>
        <Pressable onPress={() => q.refetch()} accessibilityRole="button" className="min-h-11 justify-center px-5 active:opacity-70">
          <Text className="font-sans-semibold text-sm text-muted">Couldn&apos;t load. Try again.</Text>
        </Pressable>
      </View>
    )
  if (!has) return null
  return (
    <View>
      <Band>{title}</Band>
      {children}
    </View>
  )
}

/** Trail: what's mine, or what's coming, or the record's own amount when neither. */
const Trail = ({ p, fallback }: { p: Part; fallback: bigint }) => <Money units={p.yours || p.coming || fallback} size="sm" />

function PotRow({ p, me }: { p: Pot; me: Address }) {
  const part = potPart(p, me)
  const n = p.beneficiaries.length
  const hide = usePrivate()
  return (
    <Row
      href={`/pot/${p.id}`}
      icon={<IconTile name="pot" size={44} />}
      title="Family pot"
      sub={`${part.coming ? 'Your share coming' : `For ${n} ${n === 1 ? 'person' : 'people'}`}${hide ? '' : ` · ${formatMoney(p.target)} goal`}`}
      trail={<Trail p={part} fallback={p.balance} />}
    />
  )
}

function StreamRow({ s, me, t }: { s: Stream; me: Address; t: number }) {
  const gives = same(s.payer, me)
  const other = gives ? s.payee : s.payer
  const who = useWho(other, me)
  const part = streamPart(s, me, t)
  return (
    <Row
      href={`/allowance/${s.id}`}
      icon={<WhoAvatar a={other} size={44} />}
      title={who}
      sub={gives ? 'You give · still yours' : 'You get · ready to collect'}
      trail={<Money units={part.yours} size="sm" />}
    />
  )
}

function CircleRow({ c, me }: { c: Circle; me: Address }) {
  return (
    <Row
      href={`/circle/${c.id}`}
      icon={<IconTile name="circle" size={44} />}
      title="Savings circle"
      sub={c.started ? `Round ${c.round + 1} of ${c.seats} · your deposit` : `${c.joined} of ${c.seats} joined · your deposit`}
      trail={<Money units={circlePart(c, me).yours} size="sm" />}
    />
  )
}

function EscrowRow({ e, me }: { e: Escrow; me: Address }) {
  const [label, icon] = ESCROW[e.kind]
  const sent = same(e.from, me)
  const other = sent ? e.to : e.from
  const who = useWho(other, me)
  const sub = sent ? 'You sent · held' : same(e.to, me) ? 'Coming to you' : 'Waiting for your OK'
  return (
    <Row
      href={escrowHref(e)}
      icon={<IconTile name={icon} size={44} />}
      title={e.kind === 'link' && sent ? label : `${label} · ${who}`}
      sub={sub}
      trail={<Trail p={escrowPart(e, me)} fallback={e.amount} />}
    />
  )
}

function MandateRow({ m, me, t }: { m: Mandate; me: Address; t: number }) {
  const pays = same(m.payer, me)
  const who = useWho(pays ? m.payee : m.payer, me)
  const left = m.periods - m.paid
  const hide = usePrivate()
  return (
    <Row
      href={`/autopay/${m.id}`}
      icon={<IconTile name="schedule" size={44} />}
      title={pays ? `To ${who}` : `From ${who}`}
      sub={`${hide ? 'Every' : `${formatMoney(m.amount)} every`} ${unitOf(m.period)} · ${left} left`}
      trail={<Trail p={mandatePart(m, me, t)} fallback={0n} />}
    />
  )
}
