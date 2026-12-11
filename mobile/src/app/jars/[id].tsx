import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Text, View } from 'react-native'
import { Celebrate } from '../../components/kinko/Celebrate'
import { Loading, MoneyInput, Pad, jarMeta, useAction, useMe } from '../../components/programs/kit'
import { Amount, Band, Button, Chip, CoinGeckoNote, ErrorText, IconTile, Ring, Row, Screen, Sheet } from '../../components/ui'
import { toAddress } from '../../lib/chain/chain'
import { humanError } from '../../lib/chain/errors'
import { formatMoney, fromLocal } from '../../lib/chain/money'
import { getPot, isJar, potAdds, same, txEvents } from '../../lib/chain/programs'
import { closePot, contributePot } from '../../lib/chain/tx'
import { useRates } from '../../lib/rates'

export default function JarDetail() {
  useRates()
  const id = toAddress(useLocalSearchParams<{ id: string }>().id)
  const me = useMe()
  const q = useQuery({
    queryKey: ['pot', id],
    queryFn: async () => {
      const [pot, adds] = await Promise.all([getPot(id!), potAdds(id!).catch(() => [])])
      return { pot, adds }
    },
    enabled: !!id,
  })
  const [amount, setAmount] = useState('')
  const [sheet, setSheet] = useState<'' | 'add' | 'break'>('')
  const [party, setParty] = useState(0n)
  const { busy, error, run } = useAction()

  const missing = <Screen title="Savings jar" back="/jars"><ErrorText>We couldn&apos;t find this jar.</ErrorText></Screen>
  if (!id) return missing
  if (!q.data || !me) return <Screen title="Savings jar" back="/jars">{q.error ? <ErrorText>{humanError(q.error)}</ErrorText> : <Loading />}</Screen>
  const { pot, adds } = q.data
  if (!isJar(pot) || !same(pot.beneficiaries[0], me)) return missing
  const { name, icon } = jarMeta(pot.id)
  const pct = Number(pot.balance) / Number(pot.target)
  const left = pot.target - pot.balance

  async function add() {
    const value = fromLocal(amount)
    if (!value) return
    const paid = await run(async () => {
      const sig = await contributePot(pot.id, value)
      const e = (await txEvents(sig).catch(() => [])).find((x) => x.name === 'PotPaid')
      return e?.name === 'PotPaid' ? e.data.amount : 0n
    })
    if (paid === undefined) return
    setSheet('')
    setAmount('')
    setParty(paid)
    void q.refetch()
  }

  async function breakJar() {
    // Breaking the jar closes it for good, so there's nothing to reload.
    if (await run(() => closePot(pot.id))) router.replace('/jars')
  }

  return (
    <Screen
      title={name}
      back="/jars"
      wide
      footer={
        <>
          <ErrorText>{!sheet ? error : null}</ErrorText>
          <Button title="Add money" onPress={() => (setAmount(''), setSheet('add'))} />
          {pot.balance > 0n ? <Button title="Take it out" kind="ghost" onPress={() => setSheet('break')} /> : null}
        </>
      }
    >
      <Pad className="items-center gap-4">
        <Ring value={pct} size={220} stroke={16}>
          <Text className="font-display text-6xl leading-none text-ink">{Math.floor(pct * 100)}%</Text>
          <Text className="mt-1 font-sans-semibold text-[10px] uppercase tracking-widest text-muted">Saved</Text>
        </Ring>
        <View className="flex-row items-baseline">
          <Amount value={formatMoney(pot.balance)} size="md" secret />
          <Text className="font-display text-2xl text-muted"> / {formatMoney(pot.target)}</Text>
        </View>
        {pot.round > 0n ? (
          <Chip tone="good" icon="check">{`Goal reached ${pot.round > 1n ? `${pot.round}× ` : ''}· saving again`}</Chip>
        ) : (
          <Text className="font-sans text-sm text-muted">{formatMoney(left)} to go</Text>
        )}
      </Pad>

      <View>
        <Band>Added lately</Band>
        {adds.length ? (
          adds.map((a, i) => (
            <Row key={i} icon={<IconTile name={icon} />} title="Added to jar" trail={<Text className="font-display text-2xl text-good">+{formatMoney(a.amount)}</Text>} />
          ))
        ) : (
          <Pad className="py-4">
            <Text className="font-sans text-sm text-muted">Every bit you add shows up here.</Text>
          </Pad>
        )}
      </View>
      <Pad>
        <CoinGeckoNote />
      </Pad>

      <Sheet open={sheet === 'add'} onClose={() => !busy && setSheet('')}>
        <Text className="font-display text-3xl text-ink">Add money</Text>
        <MoneyInput label="Amount" value={amount} onChange={setAmount} hint={`${formatMoney(left)} fills the jar.`} />
        <ErrorText>{error}</ErrorText>
        <Button title="Add to jar" onPress={add} busy={busy} disabled={!Number(amount)} />
      </Sheet>
      <Sheet open={sheet === 'break'} onClose={() => !busy && setSheet('')}>
        <Text className="font-display text-3xl text-ink">Take {formatMoney(pot.balance)} out?</Text>
        <Text className="font-sans text-base text-muted">It goes back to your balance and this jar closes. You can start a new one any time.</Text>
        <ErrorText>{error}</ErrorText>
        <Button title="Take it out" onPress={breakJar} busy={busy} />
        <Button title="Keep saving" kind="ghost" onPress={() => setSheet('')} disabled={busy} />
      </Sheet>
      <Celebrate
        open={party > 0n}
        title="You've reached your savings goal!"
        amount={formatMoney(party)}
        subtitle={`Great job sticking with it. Your ${name} money is in your balance.`}
        shareText={`I just saved ${formatMoney(party)} for my ${name} on Kin 🎉`}
        onClose={() => setParty(0n)}
      />
    </Screen>
  )
}
