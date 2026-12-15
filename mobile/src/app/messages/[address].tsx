import { useQuery, useQueryClient } from '@tanstack/react-query'
import { router, useIsFocused, useLocalSearchParams, type Href } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { KeyboardAvoidingView, Pressable, ScrollView, Text, TextInput, View, type ScrollViewInstance } from 'react-native'
import { Avatar, Button, Card, Chip, ErrorText, Ico, Screen, Sheet } from '../../components/ui'
import { unlock, useAccount } from '../../lib/chain/account'
import { toAddress, type Address } from '../../lib/chain/chain'
import { humanError } from '../../lib/chain/errors'
import { formatMoney } from '../../lib/chain/money'
import { nameOf, resolveName, shortAddr } from '../../lib/chain/names'
import { draft, listMessages, markThreadRead, mergeMessages, sendError, sendMessage, type ChatMessage, type Shown } from '../../lib/social/messages'
import { useRates } from '../../lib/rates'

// Web app/messages/[who]: chat with one person (account or @name): texts, money requests (Pay → Send) and payments.
// Skipped vs web: block/accept menu, Decline in-chat (do it in Requests). ponytail: polls every 4 s while open, no Pusher.

const time = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

export default function Chat() {
  useRates()
  const who = decodeURIComponent(useLocalSearchParams<{ address: string }>().address ?? '')
  const direct = toAddress(who)
  const focused = useIsFocused()
  const qc = useQueryClient()
  const { profile, canRead } = useAccount()
  const me = profile?.address
  const [found, setFound] = useState<{ address: Address; name: string } | null>(null)
  const [missing, setMissing] = useState(false)
  const [drafts, setDrafts] = useState<Shown[]>([])
  const [text, setText] = useState('')
  const [err, setErr] = useState('')
  const [money, setMoney] = useState(false) // Send/Request sheet
  const list = useRef<ScrollViewInstance>(null)

  // Account → read their @name; @name → look up their account.
  useEffect(() => {
    const h = who.replace(/^@/, '').toLowerCase()
    if (direct) nameOf(direct).then((name) => setFound({ address: direct, name }), () => {})
    else resolveName(h).then((a) => (a ? setFound({ address: a, name: h }) : setMissing(true)), () => setMissing(true))
  }, [who, direct])
  const addr = found?.address ?? direct
  const name = found?.name ? `@${found.name}` : direct ? shortAddr(direct) : ''

  const q = useQuery({
    queryKey: ['chat', me, addr],
    queryFn: () => listMessages(addr!),
    enabled: canRead && !!addr,
    refetchInterval: focused ? 4000 : false,
  })
  const msgs = q.data ? mergeMessages(q.data, drafts) : null

  const unread = !!addr && !!q.data?.some((m) => m.to === me && !m.read)
  useEffect(() => {
    if (unread && addr) void markThreadRead(addr).then(() => qc.invalidateQueries({ queryKey: ['threads'] }))
  }, [unread, addr, qc])

  async function send(body = text.trim(), retryId?: string) {
    if (!addr || !me || !body) return
    setErr('')
    setText('')
    const tmp = draft(me, addr, body, retryId)
    setDrafts((d) => [...d.filter((x) => x.id !== tmp.id), tmp])
    try {
      const real = await sendMessage(addr, body)
      setDrafts((d) => d.map((x) => (x.id === tmp.id ? real : x)))
      void qc.invalidateQueries({ queryKey: ['threads'] })
    } catch (e) {
      setDrafts((d) => d.map((x) => (x.id === tmp.id ? { ...x, pending: false, failed: true } : x)))
      setErr(sendError(e))
    }
  }

  const pay = (m: ChatMessage) =>
    m.req && router.push(`/send?to=${found?.name || m.from}&amt=${m.req.amount}&note=${encodeURIComponent(m.req.note)}&req=${m.ref}` as Href)

  function bubble(m: Shown) {
    const mine = m.from === me
    if (m.kind === 'payment')
      return (
        <View key={m.id} className="my-1 items-center">
          <Chip tone="good">{`${mine ? 'You paid' : `${name} paid you`} ${formatMoney(BigInt(m.ref || '0'))} ✓`}</Chip>
        </View>
      )
    if (m.kind === 'request') {
      const r = m.req
      if (!r) return null // request vanished
      return (
        <View key={m.id} className={`my-1 gap-2 ${mine ? 'items-end' : 'items-start'}`}>
          <View className={`max-w-[85%] rounded-[28px] px-5 py-4 ${mine ? 'rounded-br-lg bg-brand' : 'rounded-bl-lg border border-line bg-surface'}`}>
            <Text className={`font-display text-3xl ${mine ? 'text-brand-ink' : 'text-ink'}`} style={{ fontVariant: ['tabular-nums'] }}>{formatMoney(BigInt(r.amount))}</Text>
            {r.note ? <Text className={`mt-1 font-sans text-base ${mine ? 'text-brand-ink' : 'text-ink'}`}>{r.note}</Text> : null}
          </View>
          <Text className="font-sans text-xs text-muted">{mine ? 'You asked' : `${name} asked you`} · {time(m.at)}</Text>
          {r.status === 'open' ? (
            mine ? <Chip tone="warn">Waiting</Chip> : <View className="w-full max-w-80"><Button title={`Pay ${formatMoney(BigInt(r.amount))}`} onPress={() => pay(m)} /></View>
          ) : (
            <Chip tone={r.status === 'paid' ? 'good' : 'muted'}>{r.status === 'paid' ? 'Paid ✓' : 'Declined'}</Chip>
          )}
        </View>
      )
    }
    return (
      <View key={m.id} className={mine ? 'items-end' : 'items-start'}>
        <Pressable
          accessibilityRole="button"
          disabled={!m.failed}
          onPress={() => send(m.body, m.id)}
          className={`max-w-[80%] rounded-3xl px-4 py-2.5 ${mine ? 'rounded-br-md bg-brand' : 'rounded-bl-md border border-line bg-surface'} ${m.pending ? 'opacity-60' : ''} ${m.failed ? 'border-2 border-bad' : ''}`}
        >
          <Text className={`font-sans text-base ${mine ? 'text-brand-ink' : 'text-ink'}`}>{m.body}</Text>
        </Pressable>
        <Text className="px-2 font-sans text-[11px] text-muted">{m.failed ? 'Not sent · tap to retry' : m.pending ? 'Sending…' : time(m.at)}</Text>
      </View>
    )
  }

  const self = !!addr && addr === me // no chatting with yourself
  const ready = canRead && !!addr && !self
  // /request resolves @names only, so both wait for the @name (same as the header's Send money).
  const goMoney = (path: string) => {
    setMoney(false)
    if (found?.name) router.push(`${path}?to=${encodeURIComponent(found.name)}` as Href)
  }
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <Screen
        scroll={false}
        title={name}
        back="/messages"
        action={
          found?.name ? (
            <Pressable accessibilityRole="link" onPress={() => router.push(`/send?to=${found.name}` as Href)} className="h-11 justify-center rounded-full bg-brand-soft px-4 active:scale-95">
              <Text className="font-sans-semibold text-sm text-brand">Send money</Text>
            </Pressable>
          ) : undefined
        }
        footer={
          <>
            <ErrorText>{err || (q.error ? humanError(q.error) : '')}</ErrorText>
            <View className="flex-row items-end gap-2">
              <TextInput
                multiline
                maxLength={1000}
                value={text}
                onChangeText={setText}
                placeholder={`Message ${name || 'them'}`}
                editable={ready}
                accessibilityLabel="Message"
                className="max-h-32 min-h-12 flex-1 rounded-3xl border border-line bg-surface px-4 py-3 font-sans text-base text-ink"
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Send or request money"
                disabled={!found?.name}
                onPress={() => setMoney(true)}
                className={`size-12 items-center justify-center rounded-full bg-brand-soft ${found?.name ? 'active:scale-95' : 'opacity-40'}`}
              >
                <Ico name="dollar" size={22} className="text-brand" />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Send"
                disabled={!text.trim() || !ready}
                onPress={() => send()}
                className={`size-12 items-center justify-center rounded-full bg-brand ${!text.trim() || !ready ? 'opacity-40' : 'active:scale-95'}`}
              >
                <Ico name="post" size={22} className="text-brand-ink" />
              </Pressable>
            </View>
          </>
        }
      >
        <ScrollView ref={list} className="flex-1" contentContainerClassName="gap-2 pb-4" onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}>
          {missing ? <Text className="py-16 text-center font-sans text-muted">No one on Kin with that name yet.</Text> : null}
          {self ? <Text className="py-16 text-center font-sans text-muted">This is you. Chats are for talking with other people.</Text> : null}
          {!canRead ? (
            <Card className="items-center gap-3">
              <Text className="text-center font-sans-semibold text-base text-ink">Your messages are private</Text>
              <Button title="Unlock" onPress={() => unlock().catch((e) => setErr(humanError(e)))} />
            </Card>
          ) : null}
          {ready && !msgs && !q.error ? <Text className="py-16 text-center font-sans text-muted">Loading…</Text> : null}
          {msgs && !msgs.length ? (
            <View className="items-center gap-3 py-16">
              <Avatar name={found?.name} size={64} />
              <Text className="max-w-60 text-center font-sans text-sm text-muted">Say hi to {name || 'them'}. Requests and payments between you show up here too.</Text>
            </View>
          ) : null}
          {msgs?.map(bubble)}
        </ScrollView>
      </Screen>
      <Sheet open={money} onClose={() => setMoney(false)} title={name}>
        <Button title="Send" onPress={() => goMoney('/send')} />
        <Button kind="soft" title="Request" onPress={() => goMoney('/request')} />
      </Sheet>
    </KeyboardAvoidingView>
  )
}
