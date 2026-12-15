import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Pressable, Share, Text, TextInput, View } from 'react-native'
import { useCSSVariable } from 'uniwind'
import { PayQr } from '../components/core/PayQr'
import { whatsApp } from '../components/receive/PayCode'
import { Avatar, Button, Card, Delivered, ErrorText, Field, Ico, Screen, Tabs } from '../components/ui'
import { useAccount } from '../lib/chain/account'
import { humanError } from '../lib/chain/errors'
import { formatMoney, fromLocal } from '../lib/chain/money'
import { resolveName } from '../lib/chain/names'
import { walletUri } from '../lib/chain/walletUri'
import { payLink } from '../lib/links/payLink'
import { createRequest, recentPeople } from '../lib/social/contacts'
import { dueLabel, endOfDay } from '../lib/social/reminders'
import { useRates } from '../lib/rates'
import { useCurrencySymbol } from '../lib/ui/useCurrencySymbol'

const MODES = [['person', 'From a person'], ['link', 'As a link']] as const
// ponytail: fixed due choices, no calendar picker (none installed); add one if people ask for exact dates.
const DUE = [['none', 'Anytime'], ['1', 'Tomorrow'], ['3', 'In 3 days'], ['7', 'In a week']] as const
const EMOJI = ['📚', '🍕', '🏠', '🚕', '💊', '🎁']
const AMOUNT_RE = /^\d{0,9}(\.\d{0,2})?$/

/** Request (web app/request): ask a person (shows in their Requests) or make a pay-me link/QR for anyone.
 *  `?to=` prefills the person, `?amount=` the amount (local currency). */
export default function Request() {
  useRates()
  const { profile } = useAccount()
  const symbol = useCurrencySymbol()
  const muted = useCSSVariable('--color-muted')
  const params = useLocalSearchParams<{ to?: string; amount?: string }>()
  const [mode, setMode] = useState<'person' | 'link'>('person')
  const [who, setWho] = useState(params.to ?? '')
  const [amount, setAmount] = useState(params.amount && AMOUNT_RE.test(params.amount) ? params.amount : '')
  const [note, setNote] = useState('')
  const [dueMode, setDueMode] = useState<(typeof DUE)[number][0]>('none')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [sentTo, setSentTo] = useState('')
  const [now] = useState(() => Date.now()) // render-stable "today"
  const people = useQuery({ queryKey: ['recentPeople'], queryFn: recentPeople, enabled: !!profile })

  const units = Number(amount) > 0 ? fromLocal(amount) : 0n
  const name = who.trim().replace(/^@/, '').toLowerCase()
  const due = dueMode === 'none' ? null : endOfDay(now, Number(dueMode))
  const handle = profile?.name
  const what = `${formatMoney(units)}${note.trim() ? ` for ${note.trim()}` : ''}`
  const link = mode === 'link' && handle && units ? payLink(handle, units, note.trim()) : ''
  const linkText = `Hi! Please pay me ${what} on Kin:`

  async function send() {
    setBusy(true)
    setErr('')
    try {
      const to = await resolveName(name)
      if (!to) return setErr(`No one on Kin is called @${name}.`)
      if (to === profile?.address) return setErr("That's you. You can't request money from yourself.")
      await createRequest(to, units, note.trim(), due)
      setSentTo(name)
    } catch (e) {
      setErr(humanError(e))
    } finally {
      setBusy(false)
    }
  }

  if (sentTo)
    return (
      <Screen scroll={false}>
        <Delivered title="Request sent" subtitle={`@${sentTo} can pay you with one tap.`}>
          <Button title="See your requests" onPress={() => router.replace('/requests')} />
        </Delivered>
      </Screen>
    )

  const footer =
    mode === 'person' ? (
      <Button title={name ? `Ask @${name}` : 'Send request'} busy={busy} disabled={!name || !units || name === handle} onPress={send} />
    ) : (
      <>
        <Pressable
          disabled={!link}
          onPress={() => whatsApp(`${linkText} ${link}`)}
          accessibilityRole="button"
          className={`h-14 flex-row items-center justify-center gap-2 rounded-full bg-good ${link ? 'active:opacity-90' : 'opacity-40'}`}
        >
          <Ico name="share" className="text-fun-ink" />
          <Text className="font-sans-semibold text-base text-fun-ink">Send on WhatsApp</Text>
        </Pressable>
        <Button kind="ghost" title="Share link" disabled={!link} onPress={() => Share.share({ message: `${linkText} ${link}` })} />
      </>
    )

  return (
    <Screen title="Request" back="/home" footer={footer}>
      <Tabs value={mode} options={MODES} onChange={setMode} />

      {mode === 'person' ? (
        <>
          <Field label="Ask who?" placeholder="@name" autoCapitalize="none" autoCorrect={false} value={who} onChangeText={setWho} />
          {people.data?.length ? (
            <View className="flex-row flex-wrap gap-2">
              {people.data.map((p) => (
                <Pressable
                  key={p.address}
                  onPress={() => setWho(p.name)}
                  accessibilityRole="button"
                  className={`h-12 flex-row items-center gap-2 rounded-full pl-1 pr-4 ${name === p.name ? 'bg-ink' : 'bg-surface-2'}`}
                >
                  <Avatar name={p.name} size={40} />
                  <Text className={`font-sans-semibold text-sm ${name === p.name ? 'text-bg' : 'text-ink'}`}>@{p.name}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </>
      ) : null}

      {/* Big serif amount (web AmountInput) */}
      <View className="items-center gap-2 py-2">
        <Text className="font-sans-medium text-sm text-muted">Amount</Text>
        <View className="flex-row items-baseline justify-center">
          <Text className="font-display text-5xl text-muted">{symbol}</Text>
          <TextInput
            className="min-w-12 text-center font-display text-7xl text-ink"
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor={String(muted)}
            accessibilityLabel="Amount"
            value={amount}
            onChangeText={(t) => {
              const v = t.replace(',', '.')
              if (AMOUNT_RE.test(v)) setAmount(v)
            }}
          />
        </View>
      </View>

      <Field label="What's it for?" placeholder="school books" maxLength={80} value={note} onChangeText={setNote} className="text-center" />
      <View className="-mt-1 flex-row justify-center gap-2">
        {EMOJI.map((em) => (
          <Pressable
            key={em}
            accessibilityRole="button"
            accessibilityLabel={`Add ${em}`}
            onPress={() => setNote((n) => (n.includes(em) ? n : `${n.trim()} ${em}`.trim()))}
            className="size-11 items-center justify-center rounded-full bg-surface-2 active:scale-90"
          >
            <Text className="text-xl">{em}</Text>
          </Pressable>
        ))}
      </View>

      {mode === 'person' ? (
        <>
          <View className="gap-1.5">
            <Text className="font-sans-medium text-sm text-muted">Pay by</Text>
            <Tabs value={dueMode} options={DUE} onChange={setDueMode} />
            {due ? (
              <Text className="font-sans text-xs text-muted">{new Date(due).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</Text>
            ) : null}
          </View>
          {units > 0n ? (
            <View className="gap-1">
              <Text className="font-sans-medium text-sm text-muted">{name ? `@${name} will see` : 'Preview'}</Text>
              {/* Chat bubble (web social/bits Bubble, mine) */}
              <View className="max-w-[85%] self-end rounded-[28px] rounded-br-lg bg-brand px-5 py-4">
                <Text className="font-display text-4xl leading-[40px] text-brand-ink">Need {formatMoney(units)}</Text>
                {note.trim() ? <Text className="mt-2 font-sans text-base text-brand-ink">for {note.trim()}</Text> : null}
              </View>
              {due ? <Text className="self-end font-sans text-sm text-muted">{dueLabel(due)}</Text> : null}
            </View>
          ) : null}
        </>
      ) : !handle ? (
        <Card>
          <Text className="text-center font-sans text-sm text-ink">Pick a Kin name first so people know who they&apos;re paying.</Text>
        </Card>
      ) : link && profile ? (
        <Card className="items-center">
          <Text className="font-sans-semibold text-base text-ink">Pay to @{handle}</Text>
          <View className="overflow-hidden rounded-2xl">
            <PayQr text={walletUri(profile.address, units)} label={`QR code to pay @${handle} ${formatMoney(units)}`} size={220} />
          </View>
          <Text className="text-center font-sans-semibold text-base text-ink">{what}</Text>
          <Text className="font-sans text-sm text-muted">Scan with Kin or any money app</Text>
        </Card>
      ) : (
        <Text className="text-center font-sans text-sm text-muted">Enter an amount to make your link.</Text>
      )}

      <ErrorText>{err}</ErrorText>
    </Screen>
  )
}
