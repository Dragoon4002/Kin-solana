import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { Pressable, Share, Text, View } from 'react-native'
import { dueLabel, keepChoreMeta, saveChoreMeta, subscribePush, useChore, useChoreBoard, useChores, type BoardRow, type ChoreMeta } from '../../components/programs/chores'
import { Choice, EmptyState, ListScreen, Loading, MoneyInput, Pad, useAction, useMe, useWho, WhoAvatar } from '../../components/programs/kit'
import { MyKinko } from '../../components/kinko/PersonKinko'
import { PersonPicker, type Person } from '../../components/people/PersonPicker'
import { Amount, Band, Button, Chip, Delivered, ErrorText, Field, IconTile, Row, Screen } from '../../components/ui'
import { toAddress, WEB_URL, type Address } from '../../lib/chain/chain'
import { humanError } from '../../lib/chain/errors'
import { formatMoney, fromLocal } from '../../lib/chain/money'
import { CHORE_MARK, expiryAfter, nowSec, same, type Escrow } from '../../lib/chain/programs'
import { createEscrow } from '../../lib/chain/tx'

// Family chores. Parent holds the reward (to = kid, approver = parent, unlockAt = CHORE_MARK, 30-day exit).
// Kid taps "I did it!" (server + push to the parent); parent checks and pays (approve + release, one prompt).

const DAY = 86_400
const IDEAS = ['Dishes', 'Made bed', 'Homework', 'Walk the dog', 'Tidy room']
const DUE = [
  { value: 0, label: 'Today' },
  { value: 1, label: 'Tomorrow' },
  { value: 7, label: 'This week' },
]

export default function Chores() {
  const me = useMe()
  const { chores, error, loading, refreshing, refetch, metaOf } = useChores(me)
  const board = useChoreBoard(me)

  // Opened from the parent's link/QR (/chores?c=<id>&t=<title>&d=<due>): remember the title, open the chore.
  // From voice (/chores?to=&label=&amount=): open New chore pre-filled.
  const p = useLocalSearchParams<{ c?: string; t?: string; d?: string; to?: string; label?: string; amount?: string }>()
  const [creating, setCreating] = useState(!!(p.to || p.label || p.amount))
  useEffect(() => {
    const id = toAddress(p.c)
    if (!id) return
    keepChoreMeta(id, p.t, Number(p.d) || 0)
    router.replace(`/chores/${id}`)
  }, [p.c, p.t, p.d])

  if (creating) return <NewChore me={me} v={p} onClose={() => { setCreating(false); void refetch() }} />

  const all = chores ?? []
  const said = (e: Escrow) => metaOf(e.id).doneAt > 0
  const check = all.filter((e) => same(e.from, me) && said(e))
  const todo = all.filter((e) => !(same(e.from, me) && said(e)))
  const held = all.filter((e) => same(e.from, me)).reduce((a, e) => a + e.amount, 0n)
  const waiting = all.filter((e) => same(e.to, me)).reduce((a, e) => a + e.amount, 0n)
  const kid = waiting > 0n && held === 0n
  const reload = () => void Promise.all([refetch(), board.refetch()])

  return (
    <ListScreen title="Chores" back="/explore" refreshing={refreshing} onRefresh={reload} footer={<Button title="Post a chore" onPress={() => setCreating(true)} />}>
      <Pad className="items-center gap-2">
        <MyKinko size={88} mood={check.length ? 'happy' : 'calm'} />
        <Text className="font-sans-semibold text-xs uppercase tracking-widest text-muted">{kid ? 'Waiting for you' : 'Held for chores'}</Text>
        {chores ? <Amount value={formatMoney(kid ? waiting : held)} size="lg" /> : null}
        <ErrorText>{error ? humanError(error) : null}</ErrorText>
        {loading ? <Loading /> : null}
        {chores && !all.length ? <EmptyState icon="chores" title="No chores yet" sub="Post a chore with a reward. They tap 'I did it!', you check and pay." /> : null}
      </Pad>
      {check.length ? (
        <View>
          <Band>Done — check it</Band>
          {check.map((e) => <ChoreRow key={e.id} e={e} me={me} meta={metaOf(e.id)} onDone={reload} />)}
        </View>
      ) : null}
      {todo.length ? (
        <View>
          <Band>To do</Band>
          {todo.map((e) => <ChoreRow key={e.id} e={e} me={me} meta={metaOf(e.id)} onDone={reload} />)}
        </View>
      ) : null}
      {board.data?.length ? (
        <View>
          <Band>Family board · this week</Band>
          {board.data.map((r) => <BoardLine key={r.kid} r={r} me={me} />)}
        </View>
      ) : null}
    </ListScreen>
  )
}

function BoardLine({ r, me }: { r: BoardRow; me?: Address }) {
  const who = useWho(r.kid, me)
  return (
    <Row
      icon={<WhoAvatar a={r.kid} />}
      title={r.streak ? `${who} · 🔥 ${r.streak} ${r.streak === 1 ? 'week' : 'weeks'}` : who}
      sub={`${r.done} done · ${r.paid} paid · ${formatMoney(BigInt(r.earned))} earned`}
    />
  )
}

function ChoreRow({ e, me, meta, onDone }: { e: Escrow; me?: Address; meta: ChoreMeta; onDone: () => void }) {
  const { busy, error, step, act, iDo } = useChore(e, me, meta, onDone)
  const who = useWho(iDo ? e.from : e.to, me)
  const due = meta.due ? ` · due ${dueLabel(meta.due)}` : ''
  // Row opens the chore; the button sits beside it (not inside the pressable).
  return (
    <View>
      <View className="flex-row items-center pr-5">
        <View className="min-w-0 flex-1">
          <Row
            href={`/chores/${e.id}`}
            icon={<IconTile name="chores" />}
            title={`${meta.t} · ${formatMoney(e.amount)}`}
            sub={`${iDo ? `From ${who}` : who}${due}`}
          />
        </View>
        {step.fn ? (
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={act}
            className={`h-11 shrink-0 justify-center rounded-full px-4 active:scale-95 ${busy ? 'opacity-40' : ''} ${step.brand ? 'bg-brand' : 'bg-surface-2'}`}
          >
            <Text className={`font-sans-semibold text-sm ${step.brand ? 'text-brand-ink' : 'text-ink'}`}>{busy ? 'Working…' : step.label}</Text>
          </Pressable>
        ) : (
          <Chip tone={step.tone}>{step.label}</Chip>
        )}
      </View>
      {error ? <Pad><ErrorText>{error}</ErrorText></Pad> : null}
    </View>
  )
}

function NewChore({ me, v, onClose }: { me?: Address; v: { to?: string; label?: string; amount?: string }; onClose: () => void }) {
  const [kid, setKid] = useState<Person | null>(null)
  const [title, setTitle] = useState(v.label ?? '')
  const [amount, setAmount] = useState(v.amount ?? '')
  const [dueIn, setDueIn] = useState(0)
  const [posted, setPosted] = useState<{ id: Address; due: number } | null>(null)
  const { busy, error, run } = useAction()
  const value = Number(amount) > 0 ? fromLocal(amount) : 0n
  const t = title.trim()
  const selfKid = same(kid?.address, me)
  const kidName = kid?.name ? `@${kid.name}` : 'them'

  async function post() {
    if (!kid || !me || !t || !value || selfKid) return
    const due = nowSec() + dueIn * DAY
    const r = await run(() => createEscrow({ amount: value, to: kid.address, approver: me, unlockAt: CHORE_MARK, expiresAt: expiryAfter(nowSec()) }))
    if (!r) return
    setPosted({ id: r.id, due })
    await saveChoreMeta(r.id, t, due)
    void subscribePush() // parent hears "I did it!"
  }

  function tell() {
    if (!posted) return
    const q = new URLSearchParams({ c: posted.id, t, d: String(posted.due) })
    Share.share({ message: `New chore for you on Kin: ${t} — earn ${formatMoney(value)} ${WEB_URL}/chores?${q}` }).catch(() => {})
  }

  if (posted) {
    return (
      <Screen
        footer={
          <>
            <Button title={`Tell ${kidName}`} onPress={tell} />
            <Button title="Done" kind="ghost" onPress={onClose} />
          </>
        }
      >
        <Delivered title="Chore posted" subtitle={`${formatMoney(value)} is held safely. ${kidName} gets it when you OK their '${t}'.`} />
      </Screen>
    )
  }

  return (
    <Screen
      title="New chore"
      action={
        <Pressable onPress={onClose} disabled={busy} accessibilityRole="button" className="h-11 justify-center px-2">
          <Text className="font-sans text-base text-muted">Cancel</Text>
        </Pressable>
      }
      footer={<Button title={value ? `Post chore · ${formatMoney(value)}` : 'Post chore'} onPress={post} busy={busy} disabled={!kid || !t || !value || selfKid} />}
    >
      <PersonPicker label="Who's doing it?" onPick={setKid} initial={v.to} />
      <Field label="What's the chore?" placeholder="Dishes" value={title} maxLength={40} onChangeText={setTitle} />
      <View className="flex-row flex-wrap gap-2">
        {IDEAS.map((i) => (
          <Pressable key={i} accessibilityRole="button" onPress={() => setTitle(i)} className="h-11 justify-center rounded-full bg-surface-2 px-4 active:scale-95">
            <Text className="font-sans-medium text-sm text-muted">{i}</Text>
          </Pressable>
        ))}
      </View>
      <MoneyInput label="Reward" value={amount} onChange={setAmount} />
      <View className="gap-1.5">
        <Text className="font-sans-medium text-sm text-muted">Due</Text>
        <Choice options={DUE} value={dueIn} onChange={setDueIn} />
      </View>
      <ErrorText>{error || (selfKid ? 'Pick someone else to do it.' : null)}</ErrorText>
    </Screen>
  )
}
