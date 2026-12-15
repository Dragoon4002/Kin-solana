import { useQuery } from '@tanstack/react-query'
import * as Linking from 'expo-linking'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Alert, Pressable, Share, Text, View } from 'react-native'
import { byNext, daysUntil, nextBirthday } from '../components/birthdays/next'
import { PersonPicker, type Person } from '../components/people/PersonPicker'
import { Bar, EmptyState, ListScreen, Loading, MoneyInput, Pad, dateLabel, setJarMeta, useAction, useMe } from '../components/programs/kit'
import { Avatar, Button, Card, Chip, ErrorText, Field, Screen, Sheet } from '../components/ui'
import { unlock, useAccount } from '../lib/chain/account'
import type { Address } from '../lib/chain/chain'
import { humanError } from '../lib/chain/errors'
import { formatMoney, fromLocal } from '../lib/chain/money'
import { getPot, listEscrows, same, type Escrow } from '../lib/chain/programs'
import { createEscrow, createPot } from '../lib/chain/tx'
import { potLinkUrl } from '../lib/links/potLinks'
import { useRates } from '../lib/rates'
import { api, recordPayment } from '../lib/social/contacts'

// Birthdays of my people (/api/birthdays, month + day only, private to me) + group gifts.
// Group gift = a pot paying out to me (the organizer); family chips in via the pot link. Once it has paid out,
// I send the total as a name gift (escrow) that opens on the birthday.

type Bday = { address: Address; name: string; month: number; day: number; pot: Address | null; potAt: number | null }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MAX_DAY = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
const YEAR_MS = 364 * 86_400_000

const saveBirthday = (b: { address: Address; month: number; day: number; pot?: Address | null; remove?: true }) => api('/api/birthdays', 'POST', b)

export default function Birthdays() {
  useRates()
  const me = useMe()
  const { canRead } = useAccount()
  const { to } = useLocalSearchParams<{ to?: string }>() // voice pre-fill
  const [adding, setAdding] = useState(!!to)
  const [err, setErr] = useState('')
  const q = useQuery({ queryKey: ['birthdays', me], queryFn: () => api<{ birthdays: Bday[] }>('/api/birthdays').then((r) => byNext(r.birthdays)), enabled: canRead })
  // Same key + shape as the gifts screen, so both share the cache.
  const gifts = useQuery({ queryKey: ['gifts', me], queryFn: () => listEscrows(me!, 'gift').then((r) => r.escrows), enabled: !!me })
  const reload = () => (q.refetch(), gifts.refetch())

  if (adding) return <AddBirthday to={to} onClose={() => (setAdding(false), void q.refetch())} />

  return (
    <ListScreen title="Birthdays" back="/explore" refreshing={q.isRefetching} onRefresh={reload}
      footer={canRead ? <Button title="Add a birthday" onPress={() => setAdding(true)} /> : undefined}>
      <Pad className="gap-3">
        <Text className="font-sans text-base text-muted">We&apos;ll remind you a week before, so the family can chip in for one big gift.</Text>
        <ErrorText>{err || (q.error ? humanError(q.error) : null)}</ErrorText>
      </Pad>
      {!canRead ? (
        <Pad>
          <Card className="items-center gap-3">
            <Text className="text-center font-sans-semibold text-base text-ink">Your birthdays list is private</Text>
            <Button title="Unlock" onPress={() => unlock().catch((e) => setErr(humanError(e)))} />
          </Card>
        </Pad>
      ) : q.isPending ? (
        <Loading />
      ) : q.data && !q.data.length ? (
        <EmptyState icon="gift" title="No birthdays yet" sub="Add Dad's birthday and we'll remind you a week before." />
      ) : null}
      {q.data?.length && me ? (
        <Pad className="gap-3">
          {q.data.map((b) => <BirthdayCard key={b.address} b={b} me={me} sent={gifts.data} onChange={reload} />)}
        </Pad>
      ) : null}
    </ListScreen>
  )
}

function BirthdayCard({ b, me, sent, onChange }: { b: Bday; me: Address; sent?: Escrow[]; onChange: () => void }) {
  const next = nextBirthday(b.month, b.day)
  const days = daysUntil(next)
  const opensAt = next.getTime() / 1000
  // ponytail: a pot counts for this birthday if it was started in the year before it; older ones are last year's.
  const potId = b.pot && (b.potAt ?? 0) > next.getTime() - YEAR_MS ? b.pot : null
  const pot = useQuery({ queryKey: ['pot', potId], queryFn: () => getPot(potId!).catch(() => null), enabled: !!potId })
  const gift = sent?.find((e) => same(e.to, b.address) && e.unlockAt === opensAt)
  const [sheet, setSheet] = useState<'' | 'start' | 'invite'>('')
  const [amount, setAmount] = useState('')
  const [started, setStarted] = useState<Address | null>(null)
  const { busy, error, run } = useAction()
  const who = `@${b.name}`
  const p = pot.data
  const paidOut = p ? p.target * p.round : 0n
  const inviteId = started ?? p?.id
  const invite = inviteId ? `Chip in for ${who}'s birthday gift on Kin 🎂 Tap to add: ${potLinkUrl(inviteId)}` : ''

  async function start() {
    const id = await run(async () => {
      const r = await createPot(fromLocal(amount), [me], [10_000])
      setJarMeta(r.id, `Gift for ${who}`, 'gift') // pot paying only me shows as a jar on my phone: name it
      await saveBirthday({ address: b.address, month: b.month, day: b.day, pot: r.id })
      return r.id
    })
    if (id) {
      setStarted(id)
      setSheet('invite')
      onChange()
    }
  }

  async function send() {
    const ok = await run(async () => {
      const { id } = await createEscrow({ amount: paidOut, to: b.address, unlockAt: opensAt })
      void recordPayment(b.address, paidOut)
      void api('/api/gift-notes', 'POST', { id, body: `Happy birthday ${who}! From all of us` }).catch(() => {})
      await saveBirthday({ address: b.address, month: b.month, day: b.day, pot: null }).catch(() => {})
      return true
    })
    if (ok) onChange()
  }

  function remove() {
    Alert.alert(`Remove ${who}'s birthday?`, undefined, [
      { text: 'Keep', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => void run(() => saveBirthday({ address: b.address, month: b.month, day: b.day, remove: true })).then((r) => r && onChange()) },
    ])
  }

  return (
    <Card className="gap-3">
      <Pressable onLongPress={remove} accessibilityHint="Long press to remove" className="flex-row items-center gap-3">
        <Avatar name={b.name} size={44} />
        <View className="flex-1">
          <Text className="font-sans-semibold text-base text-ink">{who}</Text>
          <Text className="font-sans text-sm text-muted">{`${b.day} ${MONTHS[b.month - 1]}`}</Text>
        </View>
        <Chip tone={days <= 7 ? 'brand' : 'muted'}>{days === 0 ? 'Today 🎉' : days === 1 ? 'Tomorrow' : `In ${days} days`}</Chip>
      </Pressable>

      {gift ? (
        <Chip tone="good" icon="gift">{`Gift sent · opens ${dateLabel(opensAt)}`}</Chip>
      ) : potId && pot.isPending ? (
        <Loading />
      ) : p && p.round > 0n ? (
        <View className="gap-2">
          <Text className="font-sans text-sm text-ink">{`Everyone chipped in: ${formatMoney(paidOut)} is in your balance.`}</Text>
          <Button title={`Send it to ${who}`} onPress={send} busy={busy} />
          <Text className="font-sans text-xs text-muted">{`It opens on ${dateLabel(opensAt)}.`}</Text>
        </View>
      ) : p ? (
        <View className="gap-2">
          <Text className="font-sans text-sm text-ink">{`Group gift: ${formatMoney(p.balance)} of ${formatMoney(p.target)}`}</Text>
          <Bar value={Number(p.balance) / Number(p.target)} />
          <View className="flex-row gap-2">
            <View className="flex-1"><Button title="Invite family" kind="soft" onPress={() => setSheet('invite')} /></View>
            <View className="flex-1"><Button title="Chip in" kind="soft" onPress={() => router.push(`/pot/${p.id}`)} /></View>
          </View>
        </View>
      ) : (
        <Button title="Start group gift" kind="soft" onPress={() => (setAmount(''), setSheet('start'))} />
      )}
      <ErrorText>{sheet ? null : error}</ErrorText>

      <Sheet open={sheet === 'start'} onClose={() => !busy && setSheet('')} title={`Gift for ${who}`}>
        <MoneyInput label="How much should the family raise?" value={amount} onChange={setAmount} hint="When it's reached, it comes to you, then you send it as a birthday gift." />
        <ErrorText>{error}</ErrorText>
        <Button title="Start group gift" onPress={start} busy={busy} disabled={!(Number(amount) > 0)} />
      </Sheet>

      <Sheet open={sheet === 'invite'} onClose={() => setSheet('')} title="Invite family">
        <Text className="text-center font-sans text-sm text-muted">Anyone with the link can chip in.</Text>
        <Button title="Send on WhatsApp" onPress={() => void Linking.openURL(`https://wa.me/?text=${encodeURIComponent(invite)}`).catch(() => {})} />
        <Button title="Share another way" kind="soft" onPress={() => void Share.share({ message: invite }).catch(() => {})} />
      </Sheet>
    </Card>
  )
}

function AddBirthday({ to, onClose }: { to?: string; onClose: () => void }) {
  const [who, setWho] = useState<Person | null>(null)
  const [month, setMonth] = useState(0)
  const [day, setDay] = useState('')
  const { busy, error, run } = useAction()
  const d = Number(day)
  const ok = !!who?.name && month > 0 && d >= 1 && d <= MAX_DAY[month - 1]

  async function save() {
    if (!ok || !who) return
    if (await run(() => saveBirthday({ address: who.address, month, day: d }))) onClose()
  }

  return (
    <Screen
      title="Add a birthday"
      action={
        <Pressable onPress={onClose} disabled={busy} accessibilityRole="button" className="h-11 justify-center px-2">
          <Text className="font-sans text-base text-muted">Cancel</Text>
        </Pressable>
      }
      footer={<Button title="Save birthday" onPress={save} busy={busy} disabled={!ok} />}
    >
      <PersonPicker label="Whose birthday?" onPick={setWho} initial={to} />
      {who && !who.name ? <ErrorText>Only people on Kin for now.</ErrorText> : null}
      <View className="gap-2">
        <Text className="font-sans-medium text-sm text-muted">Month</Text>
        <View className="flex-row flex-wrap justify-between gap-y-2">
          {MONTHS.map((m, i) => (
            <Pressable key={m} onPress={() => setMonth(i + 1)} accessibilityRole="button" accessibilityState={{ selected: month === i + 1 }}
              className={`h-12 w-[23%] items-center justify-center rounded-full active:scale-95 ${month === i + 1 ? 'bg-ink' : 'bg-surface-2'}`}>
              <Text className={`font-sans-semibold text-sm ${month === i + 1 ? 'text-bg' : 'text-muted'}`}>{m}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <Field label="Day" placeholder="1–31" keyboardType="number-pad" maxLength={2} value={day} onChangeText={(v) => setDay(v.replace(/\D/g, ''))} />
      <Text className="font-sans text-sm text-muted">Just the day and month. No year, no age.</Text>
      <ErrorText>{error}</ErrorText>
    </Screen>
  )
}
