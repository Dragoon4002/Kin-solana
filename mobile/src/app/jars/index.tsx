import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { EmptyState, JAR_ICONS, ListScreen, Loading, MoneyInput, Pad, jarMeta, setJarMeta, useAction, useMe } from '../../components/programs/kit'
import { Amount, Band, Button, Chip, ErrorText, Field, Ico, IconTile, Ring, Row, Screen, type IconName } from '../../components/ui'
import { humanError } from '../../lib/chain/errors'
import { formatMoney, fromLocal } from '../../lib/chain/money'
import { isJar, listPots } from '../../lib/chain/programs'
import { createPot } from '../../lib/chain/tx'
import { useRates } from '../../lib/rates'

// Savings jar = a pot where I'm the only one paid. When it reaches the goal it pays the goal back to me by itself.

export default function Jars() {
  useRates()
  const me = useMe()
  const v = useLocalSearchParams<{ label?: string; amount?: string }>() // voice pre-fill
  const [creating, setCreating] = useState(Object.keys(v).length > 0)
  const q = useQuery({ queryKey: ['jars', me], queryFn: () => listPots(me!).then((ps) => ps.filter(isJar)), enabled: !!me })

  if (creating) return <NewJar v={v} onCancel={() => setCreating(false)} />
  const saved = q.data?.reduce((a, p) => a + p.balance, 0n) ?? 0n

  return (
    <ListScreen title="Savings jars" back="/home" refreshing={q.isRefetching} onRefresh={() => q.refetch()} footer={<Button title="New jar" onPress={() => setCreating(true)} />}>
      <Pad className="items-center gap-2">
        <Text className="font-sans-semibold text-xs uppercase tracking-widest text-muted">Saved so far</Text>
        {q.data ? <Amount value={formatMoney(saved)} size="xl" secret /> : <View className="h-14 w-40 rounded-2xl bg-surface-2" />}
      </Pad>
      <Pad>
        <ErrorText>{q.error ? humanError(q.error) : null}</ErrorText>
      </Pad>
      {q.isPending && !!me ? <Loading /> : null}
      {q.data && !q.data.length ? <EmptyState icon="jars" title="No jars yet" sub="Saving for a bike, a trip or a phone? Give it a jar and watch it fill." /> : null}
      {q.data?.length ? (
        <View>
          <Band>Your jars</Band>
          {q.data.map((p) => {
            const { name, icon } = jarMeta(p.id)
            const pct = Number(p.balance) / Number(p.target)
            return (
              <Row
                key={p.id}
                href={`/jars/${p.id}`}
                icon={<IconTile name={icon} />}
                title={name}
                sub={p.round > 0n ? <Chip tone="good" icon="check">Goal reached</Chip> : `${formatMoney(p.balance)} of ${formatMoney(p.target)}`}
                trail={
                  <Ring value={pct} size={44} stroke={5}>
                    <Text className="font-sans-bold text-[10px] text-ink">{Math.floor(pct * 100)}%</Text>
                  </Ring>
                }
              />
            )
          })}
        </View>
      ) : null}
    </ListScreen>
  )
}

function NewJar({ v, onCancel }: { v: { label?: string; amount?: string }; onCancel: () => void }) {
  const me = useMe()
  const [name, setName] = useState(v.label ?? '')
  const [icon, setIcon] = useState<IconName>('jars')
  const [goal, setGoal] = useState(v.amount ?? '')
  const { busy, error, run } = useAction()
  const value = Number(goal) > 0 ? fromLocal(goal) : 0n
  const n = name.trim()

  async function create() {
    if (!me || !n || !value) return
    const r = await run(() => createPot(value, [me], [10_000]))
    if (!r) return
    setJarMeta(r.id, n, icon)
    router.replace(`/jars/${r.id}`)
  }

  return (
    <Screen
      title="New jar"
      action={
        <Pressable onPress={onCancel} disabled={busy} accessibilityRole="button" className="h-11 justify-center px-2">
          <Text className="font-sans text-base text-muted">Cancel</Text>
        </Pressable>
      }
      footer={<Button title="Start saving" onPress={create} busy={busy} disabled={!n || !value} />}
    >
      <View className="items-center">
        <IconTile name={icon} size={96} tone="brand" />
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel="Pick an icon" className="flex-row flex-wrap justify-center gap-2">
        {JAR_ICONS.map(([k, label]) => (
          <Pressable
            key={k}
            accessibilityRole="radio"
            accessibilityLabel={label}
            accessibilityState={{ checked: k === icon }}
            onPress={() => setIcon(k)}
            className={`size-12 items-center justify-center rounded-2xl active:scale-95 ${k === icon ? 'bg-ink' : 'bg-surface-2'}`}
          >
            <Ico name={k} className={k === icon ? 'text-bg' : 'text-ink'} />
          </Pressable>
        ))}
      </View>
      <Field label="What are you saving for?" placeholder="New bike" maxLength={30} value={name} onChangeText={setName} />
      <MoneyInput label="Goal" value={goal} onChange={setGoal} hint="When the jar is full, the money lands in your balance." />
      <ErrorText>{error}</ErrorText>
    </Screen>
  )
}
