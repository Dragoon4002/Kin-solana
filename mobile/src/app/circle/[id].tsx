import { useQuery } from '@tanstack/react-query'
import * as Linking from 'expo-linking'
import { router, useLocalSearchParams } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { Pressable, Share, Text, View, useWindowDimensions } from 'react-native'
import { Kinko, type Mood } from '../../components/kinko/Kinko'
import { AddressKinko } from '../../components/kinko/PersonKinko'
import { Loading, Pad, useAction, useMe, useNow, useWho } from '../../components/programs/kit'
import { Amount, Band, Button, Card, Chip, Countdown, ErrorText, Ico, Row, Screen, Sheet } from '../../components/ui'
import { connect } from '../../lib/chain/account'
import { toAddress, type Address } from '../../lib/chain/chain'
import { humanError } from '../../lib/chain/errors'
import { formatMoney, toDollars } from '../../lib/chain/money'
import { canSettle, circleHistory, circleStart, circlePhase, getCircle, same, type Circle, type CircleMember, type CirclePhase, type KinEvent } from '../../lib/chain/programs'
import { joinCircle, leaveCircle, payCircle, settleCircle } from '../../lib/chain/tx'
import { circleLinkUrl } from '../../lib/links/circleLinks'
import { recordPayment, registerMe } from '../../lib/social/contacts'
import { daysSince, fxStats, local, useRates, useRateHistory } from '../../lib/rates'

const every = (s: number) =>
  s === 7 * 86_400 ? 'every week' : s === 30 * 86_400 ? 'every month' : s % 86_400 === 0 ? `every ${s / 86_400} days` : `every ${Math.round(s / 60)} min`

export default function CircleDetail() {
  useRates()
  const id = toAddress(useLocalSearchParams<{ id: string }>().id)
  const me = useMe()
  const now = useNow()
  const [finished, setFinished] = useState(false)
  const [inviting, setInviting] = useState(false)
  // Others join and pay from their phones, so keep it current.
  const q = useQuery({
    queryKey: ['circle', id],
    queryFn: async () => {
      const [c, history] = await Promise.all([getCircle(id!), circleHistory(id!).catch(() => [])])
      return { c, history }
    },
    enabled: !!id && !finished,
    refetchInterval: 10_000,
  })
  const { busy, error, run } = useAction()
  const started = q.data?.c.started ? circleStart(q.data.c, q.data.history) : 0
  const hist = useRateHistory(started ? daysSince(started) : 0) // off until started, and for USD

  if (finished) {
    return (
      <Screen title="Savings circle" back="/circle" footer={<Button title="Done" onPress={() => router.replace('/circle')} />}>
        <View className="flex-1 items-center justify-center gap-3 py-16">
          <Kinko size={120} mood="celebrate" />
          <Text className="text-center font-display text-3xl text-ink">Everyone had their turn</Text>
          <Text className="text-center font-sans text-base text-muted">Safety deposits are back in everyone&apos;s balance.</Text>
        </View>
      </Screen>
    )
  }
  if (!id) return <Screen title="Savings circle" back="/circle"><ErrorText>We couldn&apos;t find this circle.</ErrorText></Screen>
  if (!q.data) return <Screen title="Savings circle" back="/circle">{q.error ? <ErrorText>{humanError(q.error)}</ErrorText> : <Loading />}</Screen>
  const { c, history } = q.data
  const mine = c.members.find((m) => same(m.address, me))

  async function act(fn: () => Promise<unknown>, after?: () => void) {
    if (await run(fn)) {
      after?.()
      void q.refetch()
    }
  }

  // Invite links (circle/join.tsx) land here, so non-members see the invite (web join page).
  if (!mine) {
    const onJoin = me ? () => act(() => joinCircle(c.id), () => void registerMe()) : () => void run(connect)
    return <Invite c={c} busy={busy} error={error} connected={!!me} onJoin={onJoin} />
  }

  const n = c.seats
  const phase = circlePhase(c)
  const open = n - c.joined
  const pot = c.contribution * BigInt(n)
  const turn = c.members[c.round]
  const roundEnds = c.roundStart + c.roundLength
  const last = c.round === n - 1 // the last payout closes the circle
  const fx = hist.data && hist.data.length > 1 ? fxStats(hist.data) : null

  async function leave() {
    if (await run(() => leaveCircle(c.id))) router.replace('/circle')
  }

  let primary: ReactNode = null
  if (phase === 'gathering') primary = <Button title="Invite to circle" onPress={() => setInviting(true)} />
  else if (canSettle(c, now))
    primary = (
      <Button
        title={`Pay out turn ${c.round + 1}`}
        busy={busy}
        onPress={() =>
          act(() => settleCircle(c.id), () => {
            if (!turn.defaulted) void recordPayment(turn.address, pot)
            if (last) setFinished(true)
          })
        }
      />
    )
  else if (!mine.paid && !mine.defaulted) primary = <Button title={`Put in ${formatMoney(c.contribution)}`} onPress={() => act(() => payCircle(c.id))} busy={busy} />

  return (
    <Screen
      title="Savings circle"
      back="/circle"
      wide
      footer={
        primary || error ? (
          <>
            <ErrorText>{!inviting ? error : null}</ErrorText>
            {primary}
            {phase === 'gathering' ? <Button title="Leave and get my deposit back" kind="ghost" onPress={leave} busy={busy} /> : null}
          </>
        ) : undefined
      }
    >
      <Table c={c} phase={phase} me={me} />

      <Pad className="items-center gap-2">
        {phase === 'running' ? (
          now < roundEnds ? (
            <>
              <Text className="font-sans-semibold text-xs uppercase tracking-widest text-muted">Round closes in</Text>
              <Countdown seconds={roundEnds - now} />
            </>
          ) : (
            <Text className="font-sans-semibold text-base text-ink">Round is over. Time to pay out.</Text>
          )
        ) : (
          <Text className="text-center font-sans text-base text-muted">Starts when everyone joins · {open} {open === 1 ? 'spot' : 'spots'} open</Text>
        )}
      </Pad>

      {fx ? (
        <Pad>
          <Text className="text-center font-sans text-sm text-muted">
            Your payout is worth <Text className="font-sans-semibold text-ink">{local(fx.now * toDollars(pot))}</Text> today vs {local(fx.first * toDollars(pot))} when the circle started
          </Text>
        </Pad>
      ) : null}

      <View>
        <Band>Turns</Band>
        {c.members.map((m, i) => (
          <TurnRow key={m.address} m={m} i={i} me={me} phase={phase} round={c.round} pot={pot} />
        ))}
        {phase === 'gathering'
          ? Array.from({ length: open }, (_, k) => c.joined + k).map((i) => (
              <Row
                key={`open${i}`}
                icon={
                  <View className="size-9 items-center justify-center rounded-full border border-dashed border-line">
                    <Text className="font-sans-bold text-sm text-muted">{i + 1}</Text>
                  </View>
                }
                title={<Text className="font-sans-semibold text-base text-muted">Open spot</Text>}
                sub={`Turn ${i + 1} · whoever joins next`}
              />
            ))
          : null}
      </View>

      {phase === 'gathering' ? (
        <Pad>
          <Text className="font-sans text-sm text-muted">Everyone puts down a {formatMoney(c.deposit)} safety deposit so nobody can skip a round. It&apos;s returned at the end.</Text>
        </Pad>
      ) : null}

      {history.length ? (
        <View>
          <Band>What happened</Band>
          {history.map((e, i) => <Story key={i} e={e} me={me} />)}
        </View>
      ) : null}

      <InviteSheet c={c} open={inviting} onClose={() => setInviting(false)} />
    </Screen>
  )
}

/** Non-member view of a circle (web /circle/join). */
function Invite({ c, busy, error, connected, onJoin }: { c: Circle; busy: boolean; error: string; connected: boolean; onJoin: () => void }) {
  const open = c.seats - c.joined
  const full = circlePhase(c) === 'running' || !open
  return (
    <Screen
      title="Savings circle"
      back="/circle"
      footer={
        full ? (
          <Button title="Open Kin" kind="ghost" onPress={() => router.replace('/home')} />
        ) : (
          <>
            <ErrorText>{error}</ErrorText>
            <Card>
              <Text className="font-sans text-sm text-muted">
                A <Text className="font-sans-bold text-ink">{formatMoney(c.deposit)}</Text> safety deposit keeps everyone honest. It&apos;s returned at the end, or right away if you leave before it starts.
              </Text>
            </Card>
            <Button title={connected ? `Put down ${formatMoney(c.deposit)} and join` : 'Connect wallet to join'} onPress={onJoin} busy={busy} />
          </>
        )
      }
    >
      <View className="flex-1 items-center justify-center gap-3 py-8">
        <Kinko size={110} mood="happy" />
        <Text className="text-center font-sans text-lg text-ink">You&apos;re invited to a savings circle</Text>
        <Amount value={formatMoney(c.contribution)} />
        <Text className="text-center font-sans text-base text-muted">
          {every(c.roundLength)} · each round one person takes home {formatMoney(c.contribution * BigInt(c.seats))}
        </Text>
        <View className="flex-row flex-wrap justify-center gap-2">
          <Chip>{`${c.joined} of ${c.seats} spots filled`}</Chip>
          {!full ? <Chip tone="brand">{`Your turn: ${c.joined + 1} of ${c.seats}`}</Chip> : null}
        </View>
        {full ? <Text className="font-sans text-base text-muted">This circle is full. Ask for a new one.</Text> : null}
      </View>
    </Screen>
  )
}

function InviteSheet({ c, open, onClose }: { c: Circle; open: boolean; onClose: () => void }) {
  const spots = c.seats - c.joined
  const text = `Join my savings circle on Kin: ${formatMoney(c.contribution)} each round, and everyone takes home ${formatMoney(c.contribution * BigInt(c.seats))} once. Tap to join: ${circleLinkUrl(c.id)}`
  return (
    <Sheet open={open} onClose={onClose}>
      <Text className="font-display text-3xl text-ink">Invite to circle</Text>
      <Text className="font-sans text-base text-muted">
        {spots} {spots === 1 ? 'spot is' : 'spots are'} open. Whoever opens the link first takes the next turn.
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => void Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`)}
        className="h-14 flex-row items-center justify-center gap-2 rounded-full bg-good active:scale-[0.98]"
      >
        <Ico name="share" className="text-fun-ink" />
        <Text className="font-sans-semibold text-base text-fun-ink">Send on WhatsApp</Text>
      </Pressable>
      <Button title="Share another way" kind="soft" onPress={() => void Share.share({ message: text })} />
    </Sheet>
  )
}

/** Everyone's Kinko seated around the pot, spotlight on whose turn it is. */
function Table({ c, phase, me }: { c: Circle; phase: CirclePhase; me?: Address }) {
  const W = Math.min(useWindowDimensions().width - 40, 340)
  const n = c.seats
  const size = n <= 6 ? 60 : n <= 10 ? 46 : 34
  const turn = c.members[c.round]
  const turnName = useWho(turn?.address, me, 'Your')
  const seat = (i: number) => {
    const a = (i / n) * 2 * Math.PI - Math.PI / 2
    return { left: W * (0.5 + 0.41 * Math.cos(a)), top: W * (0.5 + 0.41 * Math.sin(a)) }
  }
  return (
    <View className="self-center" style={{ width: W, height: W }}>
      <View className="absolute items-center justify-center rounded-full border border-line bg-surface px-4" style={{ left: W * 0.18, top: W * 0.18, width: W * 0.64, height: W * 0.64 }}>
        <Text className="font-sans-semibold text-[10px] uppercase tracking-widest text-muted">{phase === 'running' ? `Turn ${c.round + 1} of ${n}` : `${c.joined} of ${n} joined`}</Text>
        <Amount value={formatMoney(c.contribution * BigInt(n))} size="md" />
        {phase === 'running' && turn ? (
          <Text numberOfLines={1} className="max-w-36 font-sans-semibold text-sm text-brand">
            {turnName}
            {same(turn.address, me) ? '' : "'s"} turn
          </Text>
        ) : null}
        {phase === 'running' ? <Text className="font-sans text-xs text-muted">{c.paidCount} of {n} put in</Text> : null}
      </View>
      {c.members.map((m, i) => (
        <Seat key={m.address} m={m} me={me} size={size} at={seat(i)} showName={n <= 8} isTurn={phase === 'running' && i === c.round} gathering={phase === 'gathering'} />
      ))}
      {phase === 'gathering'
        ? Array.from({ length: n - c.joined }, (_, k) => c.joined + k).map((i) => {
            const { left, top } = seat(i)
            return (
              <View key={`open${i}`} accessibilityLabel="Open spot" className="absolute items-center" style={{ left: left - size / 2, top: top - size / 2, width: size }}>
                <View className="items-center justify-center rounded-full border-2 border-dashed border-line opacity-60" style={{ width: size, height: size }}>
                  <View className="opacity-40">
                    <Kinko size={size - 8} mood="calm" />
                  </View>
                </View>
                {n <= 8 ? <Text className="mt-1 font-sans-semibold text-[11px] text-muted">Open</Text> : null}
              </View>
            )
          })
        : null}
    </View>
  )
}

function Seat({ m, me, size, at, showName, isTurn, gathering }: {
  m: CircleMember; me?: Address; size: number; at: { left: number; top: number }; showName: boolean; isTurn: boolean; gathering: boolean
}) {
  const who = useWho(m.address, me)
  const ok = gathering || m.paid
  const mood: Mood = m.defaulted ? 'sad' : isTurn ? 'celebrate' : ok ? 'happy' : 'calm'
  const s = isTurn ? 1.25 : 1
  return (
    <View
      className={`absolute items-center ${isTurn ? 'z-10' : ''} ${m.defaulted ? 'opacity-50' : ''}`}
      style={{ left: at.left - 40, top: at.top - size / 2, width: 80, transform: [{ scale: s }] }}
    >
      <View>
        {isTurn ? <View className="absolute -inset-2 rounded-full bg-brand-soft" /> : null}
        <View className={`rounded-full ${isTurn ? 'border-2 border-brand' : ''}`}>
          <AddressKinko address={m.address} size={size} mood={mood} />
        </View>
        {ok || m.defaulted ? (
          <View className={`absolute -bottom-0.5 -right-0.5 size-5 items-center justify-center rounded-full border-2 border-bg ${m.defaulted ? 'bg-bad' : 'bg-good'}`}>
            {m.defaulted ? <Text className="font-sans-bold text-[10px] text-fun-ink">!</Text> : <Ico name="check" size={12} className="text-fun-ink" />}
          </View>
        ) : null}
      </View>
      {showName ? <Text numberOfLines={1} className="mt-1 max-w-20 font-sans-semibold text-[11px] text-ink">{who}</Text> : null}
    </View>
  )
}

function TurnRow({ m, i, me, phase, round, pot }: { m: CircleMember; i: number; me?: Address; phase: CirclePhase; round: number; pot: bigint }) {
  const who = useWho(m.address, me)
  const past = phase === 'running' && i < round
  const isTurn = phase === 'running' && i === round
  const badge = m.defaulted ? <Chip tone="bad">Missed a round</Chip> : phase === 'gathering' ? <Chip tone="good">Joined</Chip> : m.paid ? <Chip tone="good" icon="check">Paid</Chip> : <Chip>Not yet</Chip>
  return (
    <Row
      icon={
        <View className={`size-9 items-center justify-center rounded-full ${isTurn ? 'bg-brand' : past ? 'bg-good-soft' : 'bg-surface-2'}`}>
          {past ? <Ico name="check" size={16} className="text-good" /> : <Text className={`font-sans-bold text-sm ${isTurn ? 'text-brand-ink' : 'text-muted'}`}>{i + 1}</Text>}
        </View>
      }
      title={who}
      sub={isTurn ? `Takes home ${formatMoney(pot)} this round` : past ? 'Had their turn' : `Turn ${i + 1}`}
      trail={badge}
    />
  )
}

function Story({ e, me }: { e: KinEvent; me?: Address }) {
  const a = e.name === 'CircleSettled' ? e.data.payee : e.name === 'CircleDefaulted' || e.name === 'CircleJoined' ? e.data.member : undefined
  const who = useWho(a, me)
  let line = ''
  if (e.name === 'CircleSettled')
    line = e.data.forfeited
      ? `Turn ${e.data.round + 1}'s pot is shared at the end, since ${who} missed a round.`
      : `Turn ${e.data.round + 1}: ${who} took home ${formatMoney(e.data.amount)}`
  else if (e.name === 'CircleDefaulted') line = `${who} missed turn ${e.data.round + 1}. Their deposit covered ${formatMoney(e.data.covered)}.`
  else if (e.name === 'CircleJoined') line = `${who} joined`
  if (!line) return null
  return <Row title={<Text className="font-sans-medium text-sm text-ink">{line}</Text>} />
}
