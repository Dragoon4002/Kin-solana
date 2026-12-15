import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams, type Href } from 'expo-router'
import { useState } from 'react'
import { Share, Text, View } from 'react-native'
import { ClaimList, EnvText, Envelope, ThemePicker, rememberTheme, themeOf } from '../../components/packet/Packet'
import { Choice, EmptyState, ListScreen, Loading, MoneyInput, Pad, dateLabel, useAction, useMe, useNow } from '../../components/programs/kit'
import { Button, Card, ErrorText, Field, Screen } from '../../components/ui'
import { humanError } from '../../lib/chain/errors'
import { formatMoney, fromLocal } from '../../lib/chain/money'
import { createPacket, listMyPackets, MAX_SHARES, MIN_SHARE, packetClaims, randomSplit, reclaimPacket, THEMES, type Packet, type ThemeKey } from '../../lib/links/packetLinks'
import { useRates } from '../../lib/rates'

// Festival red packets: put money in, split into shares (same for all or lucky draw), share one link with the family
// group. Each person opens one share. Unopened shares come back after a day (Take back).

type Made = { url: string; appUrl: string; theme: ThemeKey; total: bigint; shares: number }

export default function Packets() {
  const me = useMe()
  useRates()
  const v = useLocalSearchParams<{ amount?: string; count?: string }>() // voice pre-fill
  const [creating, setCreating] = useState(Object.keys(v).length > 0)
  const [made, setMade] = useState<Made | null>(null)
  const list = useQuery({ queryKey: ['packets', me], queryFn: () => listMyPackets(me!), enabled: !!me })

  if (made) return <Ready m={made} onDone={() => (setMade(null), void list.refetch())} />
  if (creating) return <NewPacket v={v} onClose={() => setCreating(false)} onMade={(m) => (setCreating(false), setMade(m))} />

  return (
    <ListScreen title="Red packets" back="/explore" refreshing={list.isRefetching} onRefresh={() => void list.refetch()}
      footer={<Button title="New red packet" onPress={() => setCreating(true)} />}>
      <Pad>
        <ErrorText>{list.error ? humanError(list.error) : null}</ErrorText>
      </Pad>
      {list.isPending && !!me ? <Loading /> : null}
      {list.data && !list.data.length ? (
        <EmptyState icon="gift" title="No red packets yet" sub="Send festival money to the family group. Everyone opens one share." />
      ) : null}
      <Pad className="gap-3">
        {list.data?.map((p) => <PacketCard key={p.id} p={p} onDone={() => void list.refetch()} />)}
      </Pad>
    </ListScreen>
  )
}

function PacketCard({ p, onDone }: { p: Packet; onDone: () => void }) {
  const now = useNow()
  const me = useMe()
  const { busy, error, run } = useAction()
  const t = THEMES[themeOf(p.id)]
  const expired = now >= p.expiresAt
  const claims = useQuery({ queryKey: ['packetClaims', p.id], queryFn: () => packetClaims(p.id) })
  return (
    <Card>
      <View className="flex-row items-center gap-3">
        <View className="size-12 items-center justify-center rounded-2xl" style={{ backgroundColor: t.bg }}>
          <Text style={{ fontSize: 24 }}>{t.emoji}</Text>
        </View>
        <View className="min-w-0 flex-1">
          <Text numberOfLines={1} className="font-sans-semibold text-base text-ink">{`${t.name} · ${p.claimed} of ${p.shares} opened`}</Text>
          <Text numberOfLines={1} className="font-sans text-sm text-muted">{expired ? 'Time is up' : `Open until ${dateLabel(p.expiresAt)}`}</Text>
        </View>
        <Text className="font-display text-2xl text-ink">{formatMoney(p.total - p.paid)}</Text>
      </View>
      {claims.data ? <View className="-mx-5"><ClaimList claims={claims.data} shares={p.shares} random={p.random} me={me} /></View> : null}
      <ErrorText>{error}</ErrorText>
      {expired ? <Button kind="soft" busy={busy} onPress={async () => (await run(() => reclaimPacket(p.id))) && onDone()} title="Take back what's left" /> : null}
    </Card>
  )
}

function NewPacket({ v, onClose, onMade }: { v: { amount?: string; count?: string }; onClose: () => void; onMade: (m: Made) => void }) {
  const [theme, setTheme] = useState<ThemeKey>('lny')
  const [amount, setAmount] = useState(v.amount ?? '')
  const [count, setCount] = useState(v.count ?? '5')
  const [mode, setMode] = useState<'equal' | 'random'>('random')
  const [check, setCheck] = useState('')
  const { busy, error, run } = useAction()

  async function make() {
    const total = fromLocal(amount || '0')
    const n = Number(count)
    if (!Number.isInteger(n) || n < 1 || n > MAX_SHARES) return setCheck(`Pick 1 to ${MAX_SHARES} people.`)
    if (total < MIN_SHARE * BigInt(n)) return setCheck(`Put in at least ${formatMoney(MIN_SHARE * BigInt(n))} so everyone gets something.`)
    setCheck('')
    const r = await run(() => createPacket(total, n, theme, mode === 'random' ? randomSplit(total, n) : undefined))
    if (r) {
      rememberTheme(r.id, theme)
      onMade({ url: r.url, appUrl: r.appUrl, theme, total, shares: n })
    }
  }

  return (
    <Screen title="New red packet" back="/packet" footer={<Button busy={busy} onPress={() => void make()}>Put money in</Button>}>
      <Envelope theme={theme} />
      <ThemePicker value={theme} onChange={setTheme} />
      <MoneyInput label="Total" value={amount} onChange={setAmount} />
      <Field label="How many people" keyboardType="number-pad" value={count} onChangeText={(v) => setCount(v.replace(/\D/g, '').slice(0, 2))} hint={`Up to ${MAX_SHARES}. One share each.`} />
      <Choice value={mode} onChange={setMode} options={[{ value: 'random', label: 'Lucky draw' }, { value: 'equal', label: 'Same for all' }]} />
      <Text className="font-sans text-sm text-muted">
        {mode === 'random' ? 'Shares are random amounts, set now. Whoever opens next gets the next one.' : 'Everyone gets the same. Any cent left over goes to the last one.'}
      </Text>
      <ErrorText>{check || error}</ErrorText>
      <Button kind="ghost" onPress={onClose}>Cancel</Button>
    </Screen>
  )
}

function Ready({ m, onDone }: { m: Made; onDone: () => void }) {
  const t = THEMES[m.theme]
  const text = `${t.emoji} A ${t.name} red packet for you on Kin! ${m.shares} shares, first come first served.\n${m.url}\nIn the Kin app: ${m.appUrl}`
  return (
    <Screen title="Red packet ready" footer={<Button title="Done" kind="ghost" onPress={onDone} />}>
      <Envelope theme={m.theme}>
        <EnvText theme={m.theme} big>{formatMoney(m.total)}</EnvText>
        <EnvText theme={m.theme}>{`${m.shares} shares`}</EnvText>
      </Envelope>
      <Text className="font-sans text-sm text-muted">Share the link once with your group. Anyone with it can open one share, so keep it in the family. Unopened shares come back to you after a day.</Text>
      <Button onPress={() => Share.share({ message: text }).catch(() => {})}>Share red packet</Button>
      <Button kind="soft" onPress={() => router.push(`/packet/open#${m.appUrl.split('#')[1]}` as Href)}>See it like they will</Button>
    </Screen>
  )
}
