import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Text, View } from 'react-native'
import { dueLabel, useChore, useChores, type ChoreMeta } from '../../components/programs/chores'
import { Loading, Pad, WhoAvatar, dateLabel, useMe, useWho } from '../../components/programs/kit'
import { AddressKinko } from '../../components/kinko/PersonKinko'
import { Amount, Band, Button, Chip, Delivered, ErrorText, IconTile, Row, Screen, type IconName } from '../../components/ui'
import { toAddress, type Address } from '../../lib/chain/chain'
import { humanError } from '../../lib/chain/errors'
import { formatMoney } from '../../lib/chain/money'
import { same, type Escrow } from '../../lib/chain/programs'

export default function ChoreDetail() {
  const id = toAddress(useLocalSearchParams<{ id: string }>().id)
  const me = useMe()
  const { chores, error, refetch, metaOf } = useChores(me)
  const [settled, setSettled] = useState<{ title: string; sub: string } | null>(null)

  // Paid / taken back chores close onchain, so show the result from here instead of re-reading.
  if (settled) {
    return (
      <Screen footer={<Button title="Done" onPress={() => router.replace('/chores')} />}>
        <Delivered title={settled.title} subtitle={settled.sub} />
      </Screen>
    )
  }
  const e = chores?.find((x) => x.id === id)
  if (!id || (chores && !e)) {
    return (
      <Screen title="Chore" back="/chores">
        <ErrorText>This chore is finished or we couldn&apos;t find it.</ErrorText>
      </Screen>
    )
  }
  if (!e) return <Screen title="Chore" back="/chores">{error ? <ErrorText>{humanError(error)}</ErrorText> : <Loading />}</Screen>
  return <Chore e={e} me={me} meta={metaOf(e.id)} onDone={() => void refetch()} onSettled={setSettled} />
}

function Chore({ e, me, meta, onDone, onSettled }: {
  e: Escrow; me?: Address; meta: ChoreMeta; onDone: () => void; onSettled: (s: { title: string; sub: string }) => void
}) {
  const other = same(e.to, me) ? e.from : e.to
  const who = useWho(other, me)
  const { busy, error, step, act, iDo, said, expired } = useChore(e, me, meta, onDone, (fn) =>
    onSettled(fn === 'pay' ? { title: 'Paid', sub: `${formatMoney(e.amount)} sent to ${who} for '${meta.t}'.` } : { title: 'Taken back', sub: `${formatMoney(e.amount)} is back in your balance.` }),
  )
  const chip = expired ? "Time's up" : said ? (iDo ? 'Waiting for OK' : 'Done — check it') : 'To do'

  type Item = { icon: IconName; title: string; sub: string; on: boolean }
  const items: Item[] = [
    { icon: 'post', title: 'Posted', sub: `${formatMoney(e.amount)} held safely`, on: true },
    { icon: 'check', title: 'Done', sub: said ? (iDo ? "You said it's done" : "They said it's done") : "Waiting for 'I did it!'", on: said },
    expired
      ? { icon: 'schedule', title: "Time's up", sub: iDo ? "It wasn't OK'd in time" : 'You can take it back', on: true }
      : { icon: 'pending', title: 'Paid', sub: 'Once it gets the OK', on: false },
  ]

  return (
    <Screen
      title="Chore"
      back="/chores"
      wide
      footer={
        step.fn ? (
          <>
            <ErrorText>{error}</ErrorText>
            <Button title={step.label} onPress={act} busy={busy} kind={step.brand ? 'primary' : 'soft'} />
          </>
        ) : undefined
      }
    >
      <Pad className="items-center gap-2">
        <AddressKinko address={e.to} size={88} mood={said ? 'happy' : 'calm'} />
        <Text className="text-center font-display text-3xl text-ink">{meta.t}</Text>
        <Amount value={formatMoney(e.amount)} size="lg" />
        <View className="items-center">
          <Chip tone={said && !expired ? 'warn' : 'muted'}>{chip}</Chip>
        </View>
      </Pad>

      <View>
        <Band>Details</Band>
        <Row icon={<WhoAvatar a={other} size={40} />} title={who} sub={iDo ? 'Posted it' : 'Doing it'} />
        {meta.due > 0 ? <Row icon={<IconTile name="schedule" size={40} />} title="Due" trail={dueLabel(meta.due)} /> : null}
        <Row icon={<IconTile name="safe" size={40} />} title="Held safely until" trail={dateLabel(e.expiresAt)} />
      </View>

      <View>
        <Band>Progress</Band>
        {items.map((s) => (
          <Row key={s.title + s.icon} icon={<View className={s.on ? '' : 'opacity-40'}><IconTile name={s.icon} size={40} tone={s.on ? 'brand' : 'neutral'} /></View>} title={s.title} sub={s.sub} />
        ))}
      </View>
    </Screen>
  )
}
