import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { PotFor } from '../../components/pot/PotFor'
import { forgetPot, seenPots, splitBps } from '../../components/pot/seen'
import { Choice, EmptyState, ListScreen, Loading, MoneyInput, Pad, WhoAvatar, useAction, useMe, useWho } from '../../components/programs/kit'
import { PersonPicker, type Person } from '../../components/people/PersonPicker'
import { Band, Button, ErrorText, Field, IconTile, Ring, Row, Screen } from '../../components/ui'
import { toAddress, type Address } from '../../lib/chain/chain'
import { humanError } from '../../lib/chain/errors'
import { formatMoney, fromLocal } from '../../lib/chain/money'
import { getPot, isJar, listPots, same, type Pot } from '../../lib/chain/programs'
import { createPot } from '../../lib/chain/tx'
import { parsePotLink } from '../../lib/links/potLinks'
import { useRates } from '../../lib/rates'

const MAX_FOR = 5 // program MAX_BEN

/** Pots I made or get paid from, plus ones I opened from a link (savings jars live on /jars). */
async function myPots(me: Address): Promise<Pot[]> {
  const mine = await listPots(me)
  const extra = seenPots().filter((id) => !mine.some((p) => p.id === id))
  const seen = await Promise.all(
    extra.map((id) => {
      const a = toAddress(id)
      // Closed pots disappear; drop them from the device list too.
      return a ? getPot(a).catch(() => (forgetPot(id), null)) : null
    }),
  )
  return [...mine, ...seen.filter((p): p is Pot => !!p)].filter((p) => !isJar(p))
}

export default function Pots() {
  useRates()
  const me = useMe()
  const v = useLocalSearchParams<{ to?: string; amount?: string }>() // voice pre-fill
  const [creating, setCreating] = useState(Object.keys(v).length > 0)
  const [link, setLink] = useState('')
  const q = useQuery({ queryKey: ['pots', me], queryFn: () => myPots(me!), enabled: !!me })
  // A pot link ends in "#<pot id>"; a bare id works too.
  const pasted = parsePotLink(link.trim().split('#').pop() ?? '')

  if (creating) return <NewPot me={me} v={v} onCancel={() => setCreating(false)} />

  return (
    <ListScreen title="Family pots" back="/explore" refreshing={q.isRefetching} onRefresh={() => q.refetch()} footer={<Button title="Start a pot" onPress={() => setCreating(true)} />}>
      <Pad className="gap-3">
        <Text className="font-sans text-base text-muted">Chip in together from anywhere. When the pot is full, it pays out by itself.</Text>
        <Field label="Got a pot link?" placeholder="Paste it here" autoCapitalize="none" autoCorrect={false} value={link} onChangeText={setLink} />
        {pasted ? <Button title="Open pot" kind="soft" onPress={() => router.push(`/pot/${pasted}`)} /> : null}
        <ErrorText>{q.error ? humanError(q.error) : null}</ErrorText>
      </Pad>
      {q.isPending && !!me ? <Loading /> : null}
      {q.data && !q.data.length ? <EmptyState icon="pot" title="No pots yet" sub="Brothers and sisters abroad, one pot for Mum's monthly costs." /> : null}
      {q.data?.length ? (
        <View>
          <Band>Your pots</Band>
          {q.data.map((p) => {
            const pct = Number(p.balance) / Number(p.target)
            return (
              <Row
                key={p.id}
                href={`/pot/${p.id}`}
                icon={p.beneficiaries.length > 1 ? <IconTile name="pot" tone="brand" /> : <WhoAvatar a={p.beneficiaries[0]} size={44} />}
                title={<Text>For <PotFor p={p} me={me} /></Text>}
                sub={`${formatMoney(p.balance)} of ${formatMoney(p.target)}`}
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

type ForWhom = 'one' | 'some'

function Chosen({ a, me, onRemove }: { a: Address; me?: Address; onRemove: () => void }) {
  const who = useWho(a, me)
  return (
    <View className="h-11 flex-row items-center gap-2 rounded-full border border-line bg-surface pl-1 pr-1">
      <WhoAvatar a={a} size={32} />
      <Text className="font-sans-medium text-sm text-ink">{who}</Text>
      <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel={`Remove ${who}`} className="size-9 items-center justify-center">
        <Text className="font-sans text-lg text-muted">×</Text>
      </Pressable>
    </View>
  )
}

function NewPot({ me, v, onCancel }: { me?: Address; v: { to?: string; amount?: string }; onCancel: () => void }) {
  const [mode, setMode] = useState<ForWhom>('one')
  const [one, setOne] = useState<Person | null>(null)
  const [some, setSome] = useState<Address[]>([])
  const [picked, setPicked] = useState<Person | null>(null)
  const [pickerKey, setPickerKey] = useState(0)
  const [target, setTarget] = useState(v.amount ?? '')
  const { busy, error, run } = useAction()
  const value = Number(target) > 0 ? fromLocal(target) : 0n
  const bens = mode === 'one' ? (one ? [one.address] : []) : some
  // Only me = a savings jar, which lives on /jars.
  const onlyMe = bens.length === 1 && same(bens[0], me)

  function add() {
    if (picked && !some.some((m) => same(m, picked.address))) setSome([...some, picked.address])
    setPicked(null)
    setPickerKey((k) => k + 1)
  }

  async function create() {
    if (!bens.length || !value || onlyMe) return
    const r = await run(() => createPot(value, bens, splitBps(bens.length)))
    if (r) router.replace(`/pot/${r.id}`)
  }

  return (
    <Screen
      title="New pot"
      action={
        <Pressable onPress={onCancel} disabled={busy} accessibilityRole="button" className="h-11 justify-center px-2">
          <Text className="font-sans text-base text-muted">Cancel</Text>
        </Pressable>
      }
      footer={<Button title="Start pot" onPress={create} busy={busy} disabled={!bens.length || !value || onlyMe} />}
    >
      <View className="gap-2">
        <Text className="font-sans-medium text-sm text-muted">Who is it for?</Text>
        <Choice<ForWhom> options={[{ value: 'one', label: 'One person' }, { value: 'some', label: 'A few people' }]} value={mode} onChange={setMode} />
      </View>
      {mode === 'one' ? <PersonPicker label="Person" onPick={setOne} initial={v.to} /> : null}
      {mode === 'some' ? (
        <View className="gap-3">
          {some.length ? (
            <View className="flex-row flex-wrap gap-2">
              {some.map((m) => <Chosen key={m} a={m} me={me} onRemove={() => setSome(some.filter((x) => x !== m))} />)}
            </View>
          ) : null}
          {some.length < MAX_FOR ? (
            <>
              <PersonPicker key={pickerKey} label="Add a person" onPick={setPicked} exclude={new Set(some)} />
              <Button title="Add" kind="soft" onPress={add} disabled={!picked} />
            </>
          ) : null}
          {some.length > 1 ? <Text className="font-sans text-sm text-muted">{`Each payout is split equally between ${some.length} people (up to ${MAX_FOR}).`}</Text> : null}
        </View>
      ) : null}
      <MoneyInput label="Goal each month" value={target} onChange={setTarget} hint="Paid out the moment the pot reaches it." />
      {onlyMe ? <ErrorText>Saving for yourself? Start a savings jar instead.</ErrorText> : null}
      <Text className="font-sans text-sm text-muted">Once it&apos;s ready, share a link — anyone in the family can chip in.</Text>
      <ErrorText>{error}</ErrorText>
    </Screen>
  )
}
