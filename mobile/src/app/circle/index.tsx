import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { Kinko } from '../../components/kinko/Kinko'
import { Choice, EmptyState, ListScreen, Loading, MoneyInput, Pad, useAction, useMe, useWho } from '../../components/programs/kit'
import { Band, Button, Card, Chip, ErrorText, Field, Row, Screen } from '../../components/ui'
import { toAddress, type Address } from '../../lib/chain/chain'
import { humanError } from '../../lib/chain/errors'
import { formatMoney, fromLocal } from '../../lib/chain/money'
import { circlePhase, listCircles, type Circle } from '../../lib/chain/programs'
import { createCircle } from '../../lib/chain/tx'
import { useRates } from '../../lib/rates'

const MAX = 12
const ROUND_LENGTHS = [
  { value: 7 * 86_400, label: 'Weekly' },
  { value: 30 * 86_400, label: 'Monthly' },
  { value: 300, label: '5 min (demo)' },
]

export default function Circles() {
  useRates()
  const me = useMe()
  const v = useLocalSearchParams<Fill>() // voice pre-fill
  const [creating, setCreating] = useState(Object.keys(v).length > 0)
  const [link, setLink] = useState('')
  const q = useQuery({ queryKey: ['circles', me], queryFn: () => listCircles(me!), enabled: !!me })

  if (creating) return <NewCircle v={v} onCancel={() => setCreating(false)} />
  // Pasted invite link ("…/circle/join#<circle id>") or a bare id. Tapped links open circle/join.tsx directly.
  const invited = toAddress(link.trim().split('#').pop())

  return (
    <ListScreen title="Savings circles" back="/explore" refreshing={q.isRefetching} onRefresh={() => q.refetch()} footer={<Button title="Start a circle" onPress={() => setCreating(true)} />}>
      <Pad className="gap-4">
        <Text className="font-sans text-base text-muted">Friends put in the same amount each round. Each round, one person takes it all home.</Text>
        <ErrorText>{q.error ? humanError(q.error) : null}</ErrorText>
        {q.isPending && !!me ? <Loading /> : null}
        {q.data && !q.data.length ? <EmptyState icon="circle" title="No circles yet" sub="Save together like a chit fund or tanda. Kin keeps everyone's turn fair." /> : null}
      </Pad>
      {q.data?.length ? (
        <View>
          <Band>Your circles</Band>
          {q.data.map((c) => <CircleRow key={c.id} c={c} me={me} />)}
        </View>
      ) : null}
      <Pad className="gap-3">
        <Field label="Got an invite link?" placeholder="Paste it here" autoCapitalize="none" autoCorrect={false} value={link} onChangeText={setLink} />
        {invited ? <Button title="Open invite" kind="soft" onPress={() => router.push(`/circle/${invited}`)} /> : null}
      </Pad>
    </ListScreen>
  )
}

function CircleRow({ c, me }: { c: Circle; me?: Address }) {
  const running = circlePhase(c) === 'running'
  const turn = useWho(c.members[c.round]?.address, me)
  return (
    <Row
      href={`/circle/${c.id}`}
      icon={<Kinko size={44} mood={running ? 'happy' : 'calm'} />}
      title={`${c.seats} people · ${formatMoney(c.contribution)} each`}
      sub={running ? `Turn ${c.round + 1}: ${turn}` : `${formatMoney(c.contribution * BigInt(c.seats))} each turn`}
      trail={running ? <Chip tone="good">Live</Chip> : <Chip tone="brand">{`${c.joined}/${c.seats} joined`}</Chip>}
    />
  )
}

type Fill = { amount?: string; every?: string; count?: string }

function NewCircle({ v, onCancel }: { v: Fill; onCancel: () => void }) {
  const [amount, setAmount] = useState(v.amount ?? '')
  const [length, setLength] = useState(ROUND_LENGTHS[v.every === 'week' ? 0 : 1].value)
  const [seats, setSeats] = useState(Math.min(MAX, Math.max(2, Number(v.count) || 4))) // ponytail: "5 friends" taken as 5 total, not 5 + you
  const { busy, error, run } = useAction()
  const value = Number(amount) > 0 ? fromLocal(amount) : 0n
  const n = BigInt(seats)

  async function create() {
    if (!value) return
    const r = await run(() => createCircle(value, seats, length))
    if (r) router.replace(`/circle/${r.id}`)
  }

  return (
    <Screen
      title="New circle"
      action={
        <Pressable onPress={onCancel} disabled={busy} accessibilityRole="button" className="h-11 justify-center px-2">
          <Text className="font-sans text-base text-muted">Cancel</Text>
        </Pressable>
      }
      footer={<Button title="Start circle" onPress={create} busy={busy} disabled={!value} />}
    >
      <MoneyInput label="Everyone puts in, each round" value={amount} onChange={setAmount} />
      <View className="gap-1.5">
        <Text className="font-sans-medium text-sm text-muted">How often?</Text>
        <Choice options={ROUND_LENGTHS} value={length} onChange={setLength} />
      </View>
      <View className="gap-1.5">
        <Text className="font-sans-medium text-sm text-muted">How many people, with you?</Text>
        <View className="h-14 flex-row items-center justify-between rounded-full border border-line bg-surface px-1">
          <Step label="−" a11y="Fewer people" onPress={() => setSeats(seats - 1)} disabled={seats <= 2} />
          <Text className="font-display text-2xl text-ink">{seats}</Text>
          <Step label="+" a11y="More people" onPress={() => setSeats(seats + 1)} disabled={seats >= MAX} />
        </View>
        <Text className="font-sans text-xs text-muted">You take turn 1. Share a link next. Friends take the next turns in the order they join.</Text>
      </View>
      {value > 0n ? (
        <Card>
          <Text className="font-sans text-sm text-muted">
            Each round someone takes home <Text className="font-sans-bold text-ink">{formatMoney(n * value)}</Text>. Everyone, you too, puts down a{' '}
            <Text className="font-sans-bold text-ink">{formatMoney((n - 1n) * value)}</Text> safety deposit so nobody can skip a round. It&apos;s returned at the end.
          </Text>
        </Card>
      ) : null}
      <ErrorText>{error}</ErrorText>
    </Screen>
  )
}

const Step = ({ label, a11y, onPress, disabled }: { label: string; a11y: string; onPress: () => void; disabled: boolean }) => (
  <Pressable accessibilityRole="button" accessibilityLabel={a11y} onPress={onPress} disabled={disabled} className={`size-12 items-center justify-center ${disabled ? 'opacity-30' : ''}`}>
    <Text className="font-sans-bold text-2xl text-ink">{label}</Text>
  </Pressable>
)
