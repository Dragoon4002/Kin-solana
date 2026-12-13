import * as Clipboard from 'expo-clipboard'
import * as Linking from 'expo-linking'
import { useQuery } from '@tanstack/react-query'
import { Redirect, router, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { Share, Text, View } from 'react-native'
import { Celebrate } from '../../components/kinko/Celebrate'
import { PotFor } from '../../components/pot/PotFor'
import { rememberPot } from '../../components/pot/seen'
import { Loading, MoneyInput, Pad, WhoAvatar, useAction, useMe, useWho } from '../../components/programs/kit'
import { Amount, Band, Button, Chip, ErrorText, Row, Ring, Screen, Sheet } from '../../components/ui'
import { toAddress, type Address } from '../../lib/chain/chain'
import { formatMoney, fromLocal } from '../../lib/chain/money'
import { getPot, isJar, potAdds, potPayouts, same, txEvents } from '../../lib/chain/programs'
import { closePot as closePotTx, contributePot } from '../../lib/chain/tx'
import { cardLink } from '../../lib/links/cardLink'
import { potLinkUrl } from '../../lib/links/potLinks'
import { recordPayment } from '../../lib/social/contacts'
import { useRates } from '../../lib/rates'

// Anyone with the link can chip in (non-members see the same screen); only the creator and the people it pays can end it.

const INVITE = 'Chip in to our family pot on Kin — it pays out by itself when full. Tap to see it:'

export default function PotDetail() {
  useRates()
  const id = toAddress(useLocalSearchParams<{ id: string }>().id)
  const me = useMe()
  const q = useQuery({
    queryKey: ['pot', id, 'family'],
    queryFn: async () => {
      const [pot, payouts, adds] = await Promise.all([getPot(id!), potPayouts(id!).catch(() => []), potAdds(id!).catch(() => [])])
      return { pot, payouts, adds }
    },
    enabled: !!id,
  })
  const [amount, setAmount] = useState('')
  const [sheet, setSheet] = useState<'' | 'chip' | 'close' | 'invite'>('')
  const [copied, setCopied] = useState(false)
  const [party, setParty] = useState(0n)
  const { busy, error, run } = useAction()

  // Opened from a link: keep it on my list even though listPots only finds pots I made or get paid from.
  useEffect(() => {
    if (q.data && !(isJar(q.data.pot) && same(q.data.pot.creator, me))) rememberPot(q.data.pot.id)
  }, [q.data, me])

  const missing = (
    <Screen title="Family pot" back="/pot">
      <ErrorText>This pot has closed or the link is wrong.</ErrorText>
    </Screen>
  )
  if (!id) return missing
  if (!q.data) return q.error ? missing : <Screen title="Family pot" back="/pot"><Loading /></Screen>
  const { pot, payouts, adds } = q.data
  // A jar-shaped pot opened by someone else = a group gift (birthdays): they chip in here; only the owner gets the jar screen.
  if (isJar(pot) && same(pot.creator, me)) return <Redirect href={`/jars/${pot.id}`} />

  const iGet = pot.beneficiaries.some((b) => same(b, me))
  const canClose = iGet || same(pot.creator, me)
  const split = pot.beneficiaries.length
  const pct = Number(pot.balance) / Number(pot.target)
  const left = pot.target - pot.balance
  const take = iGet && split === 1
  const message = `${INVITE} ${cardLink({ kind: 'win', title: 'Chip in to our family pot', sub: `${formatMoney(left)} to go`, pot: pot.id })}`
  // Who put in this round, biggest first.
  const thisRound = new Map<Address, bigint>()
  for (const a of adds) if (a.round === pot.round) thisRound.set(a.from, (thisRound.get(a.from) ?? 0n) + a.amount)
  const putIn = [...thisRound].sort((x, y) => (y[1] > x[1] ? 1 : -1))

  async function chipIn() {
    const value = fromLocal(amount)
    if (!value) return
    const paid = await run(async () => {
      const sig = await contributePot(pot.id, value)
      const e = (await txEvents(sig).catch(() => [])).find((x) => x.name === 'PotPaid')
      // Can be several rounds at once when one add overfills it.
      return e?.name === 'PotPaid' ? e.data.amount : 0n
    })
    if (paid === undefined) return void q.refetch() // a failed add may mean someone else filled it first
    if (paid && split === 1) void recordPayment(pot.beneficiaries[0], paid)
    setSheet('')
    setAmount('')
    setParty(paid)
    void q.refetch()
  }

  async function closePot() {
    // Closing ends the pot for good, so there's nothing to reload.
    if (await run(() => closePotTx(pot.id))) router.replace('/pot')
  }

  return (
    <Screen
      title="Family pot"
      back="/pot"
      wide
      footer={
        <>
          <ErrorText>{!sheet ? error : null}</ErrorText>
          <Button title="Chip in" onPress={() => (setAmount(''), setSheet('chip'))} />
          <Button title="Invite family" kind="soft" onPress={() => (setCopied(false), setSheet('invite'))} />
          {canClose && pot.balance > 0n ? <Button title={take ? "Take what's there now" : "Pay out what's there now"} kind="ghost" onPress={() => setSheet('close')} /> : null}
        </>
      }
    >
      <Pad className="items-center gap-4">
        <View className="flex-row items-center gap-2">
          {split === 1 ? <WhoAvatar a={pot.beneficiaries[0]} size={28} /> : null}
          <Text className="font-sans text-sm text-muted">For <PotFor p={pot} me={me} /></Text>
        </View>
        <Ring value={pct} size={220} stroke={16}>
          <Text className="font-display text-6xl leading-none text-ink">{Math.floor(pct * 100)}%</Text>
          <Text className="mt-1 font-sans-semibold text-[10px] uppercase tracking-widest text-muted">Filled</Text>
        </Ring>
        <View className="flex-row items-baseline">
          <Amount value={formatMoney(pot.balance)} size="md" />
          <Text className="font-display text-2xl text-muted"> / {formatMoney(pot.target)}</Text>
        </View>
        <Text className="text-center font-sans text-sm text-muted">
          {`${formatMoney(left)} to go — then it pays out by itself${split > 1 ? `, split between ${split} people` : ''}.`}
        </Text>
        {payouts.length ? (
          <Chip tone="good" icon="check">{`Paid out ${payouts.length}× · ${formatMoney(payouts.reduce((a, p) => a + p.amount, 0n))}`}</Chip>
        ) : null}
      </Pad>

      <View>
        <Band>This round</Band>
        {putIn.length ? (
          putIn.map(([m, put]) => <Adder key={m} a={m} me={me} put={put} />)
        ) : (
          <Pad className="py-4">
            <Text className="font-sans text-sm text-muted">No one has chipped in yet this round.</Text>
          </Pad>
        )}
      </View>

      <Sheet open={sheet === 'chip'} onClose={() => !busy && setSheet('')}>
        <Text className="font-display text-3xl text-ink">Chip in</Text>
        <MoneyInput label="Amount" value={amount} onChange={setAmount} hint={`${formatMoney(left)} fills the pot.`} />
        <ErrorText>{error}</ErrorText>
        <Button title="Add to pot" onPress={chipIn} busy={busy} disabled={!Number(amount)} />
      </Sheet>
      <Sheet open={sheet === 'invite'} onClose={() => setSheet('')}>
        <Text className="font-display text-3xl text-ink">Invite family</Text>
        <Text className="font-sans text-base text-muted">Anyone with the link can see the pot and chip in.</Text>
        <Button title="Send on WhatsApp" onPress={() => void Linking.openURL(`https://wa.me/?text=${encodeURIComponent(message)}`).catch(() => {})} />
        {/* Android always reports "shared", so no tick here. */}
        <Button title="Share another way" kind="soft" onPress={() => void Share.share({ message }).catch(() => {})} />
        <Button title={copied ? 'Link copied ✓' : 'Copy link'} kind="ghost" onPress={() => (void Clipboard.setStringAsync(potLinkUrl(pot.id)), setCopied(true))} />
      </Sheet>
      <Sheet open={sheet === 'close'} onClose={() => !busy && setSheet('')}>
        <Text className="font-display text-3xl text-ink">{`${take ? 'Take' : 'Pay out'} ${formatMoney(pot.balance)} now?`}</Text>
        <Text className="font-sans text-base text-muted">
          {`${split > 1 ? `It's split between ${split} people and the pot closes.` : 'The pot closes after this.'} Family can start a new one any time.`}
        </Text>
        <ErrorText>{error}</ErrorText>
        <Button title={take ? 'Take it and close' : 'Pay out and close'} onPress={closePot} busy={busy} />
        <Button title="Keep it going" kind="ghost" onPress={() => setSheet('')} disabled={busy} />
      </Sheet>
      <Celebrate
        open={party > 0n}
        title="The pot is full!"
        amount={formatMoney(party)}
        subtitle="It's on its way to them. Everyone chipped in."
        shareText="Our family pot just filled up on Kin 🎉"
        card={{ kind: 'goal', amount: party, title: 'Family pot', pot: pot.id }}
        onClose={() => setParty(0n)}
      />
    </Screen>
  )
}

function Adder({ a, me, put }: { a: Address; me?: Address; put: bigint }) {
  return <Row icon={<WhoAvatar a={a} size={40} />} title={useWho(a, me)} trail={<Text className="font-display text-2xl text-good">+{formatMoney(put)}</Text>} />
}
