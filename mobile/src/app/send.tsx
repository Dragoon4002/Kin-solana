import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import * as Linking from 'expo-linking'
import { router, useLocalSearchParams, type Href } from 'expo-router'
import { useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, Share, Text, View } from 'react-native'
import { useCSSVariable } from 'uniwind'
import { Keypad } from '../components/core/Keypad'
import { PersonPicker, type Person } from '../components/people/PersonPicker'
import { Avatar, Button, Delivered, ErrorText, Field, Ico, Screen, Tabs } from '../components/ui'
import { isUnlocked, unlock, useAccount } from '../lib/chain/account'
import { getBalance } from '../lib/chain/activity'
import { toAddress } from '../lib/chain/chain'
import { humanError } from '../lib/chain/errors'
import { formatMoney, fromLocal, getCurrency } from '../lib/chain/money'
import { nameOf, resolveName, shortAddr } from '../lib/chain/names'
import { sendDollars } from '../lib/chain/tx'
import { createLink } from '../lib/links/claimLink'
import { localAmount, parseAmt, unitsToLocal } from '../lib/links/payLink'
import { fxStats, local, useRateHistory, useRates } from '../lib/rates'
import { recordPayment, settleRequest } from '../lib/social/contacts'
import { CATEGORIES, setCategory, setNote, type CategoryId } from '../lib/ui/categories'
import { useCurrencySymbol } from '../lib/ui/useCurrencySymbol'

// Web app/src/app/send/SendForm.tsx: Pay to a person or as a link. Keypad instead of the web's typed amount.
// `to` = @name or raw account, `amt` = exact dollar units (pay link), `amount` = local amount (Home), `note`, `req` = request being paid,
// `cur` = currency `amount` was typed in (price-alert push; converted if the phone's currency differs).
type Mode = 'person' | 'link'
const MODES = [['person', 'To a person'], ['link', 'As a link']] as const

export default function Send() {
  const params = useLocalSearchParams<{ to?: string; amt?: string; amount?: string; cur?: string; note?: string; req?: string }>()
  const rawTo = params.to?.trim() ?? ''
  const toAddr = toAddress(rawTo) // scanned from another app's code: raw account (case-sensitive)
  const to = toAddr ?? rawTo.replace(/^@/, '').toLowerCase()
  const me = useAccount().profile?.address
  const qc = useQueryClient()
  useRates()
  const symbol = useCurrencySymbol()
  const brand = String(useCSSVariable('--color-brand'))
  const [currency] = useState(getCurrency)
  const [mode, setMode] = useState<Mode>('person')
  const [person, setPerson] = useState<Person | null>(null)
  const [picking, setPicking] = useState(!to)
  const [linkUnits] = useState(() => parseAmt(params.amt ?? null)) // exact dollar units from a pay link win
  const [amount, setAmount] = useState(() => {
    if (linkUnits) return unitsToLocal(linkUnits, currency)
    return localAmount(params.amount, params.cur, currency) // typed local amount from Home's keypad / an alert
  })
  const [note, setNoteText] = useState(() => (params.note ?? '').slice(0, 80))
  const [cat, setCat] = useState<CategoryId | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [err, setErr] = useState('')
  const [link, setLink] = useState<{ url: string; units: bigint } | null>(null)
  const [copied, setCopied] = useState(false)

  const balance = useQuery({ queryKey: ['balance', me], queryFn: () => getBalance(me!), enabled: !!me })
  const hist = useRateHistory(30, currency)
  const fx = hist.data && hist.data.length > 1 ? fxStats(hist.data) : null

  useEffect(() => {
    if (!to) return
    if (toAddr) {
      nameOf(toAddr).catch(() => '').then((name) => setPerson({ address: toAddr, name }))
      return
    }
    resolveName(to)
      .then((a) => (a ? setPerson({ address: a, name: to }) : setPicking(true)))
      .catch(() => setPicking(true))
  }, [to, toAddr])

  const units = linkUnits && amount === unitsToLocal(linkUnits, currency) ? linkUnits : Number(amount) > 0 ? fromLocal(amount, currency) : 0n
  const tooLow = balance.data !== undefined && units > balance.data
  const ready = units > 0n && !tooLow && (mode === 'link' || !!person)
  const who = person?.name ? `@${person.name}` : person ? shortAddr(person.address) : ''

  function label(hash: string) {
    if (cat) setCategory(hash, cat)
    setNote(hash, note)
  }

  async function send() {
    if (!ready) return
    setErr('')
    setStatus(isUnlocked() ? (mode === 'link' ? 'Holding it safely…' : `Sending to ${who}…`) : 'Confirm in the pop-up')
    const slow = setTimeout(() => setStatus('Almost there…'), 2500)
    try {
      if (mode === 'link') {
        const { address } = await unlock()
        const { url, sig } = await createLink(address, units)
        label(sig)
        qc.invalidateQueries({ queryKey: ['balance'] })
        setLink({ url, units })
      } else {
        const t0 = Date.now()
        const sig = await sendDollars(person!.address, units)
        const ms = Date.now() - t0
        label(sig)
        if (person!.name) recordPayment(person!.address, units, sig).catch(() => {}) // not on Kin: keep them out of the phonebook
        if (params.req) settleRequest(params.req, 'paid', sig).catch(() => {}) // paying a request from /requests
        qc.invalidateQueries({ queryKey: ['balance'] })
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
        router.replace(`/receipt/${sig}?to=${encodeURIComponent(person!.name || person!.address)}&amt=${units}&ms=${ms}` as Href)
        return // keep the progress screen up while the receipt opens
      }
    } catch (e) {
      setErr(humanError(e))
    } finally {
      clearTimeout(slow)
    }
    setStatus(null)
  }

  if (link) {
    const money = formatMoney(link.units, currency)
    const text = `I sent you ${money} on Kin.${note.trim() ? ` "${note.trim()}"` : ''} Tap to collect it:`
    return (
      <Screen>
        <View className="flex-1 pt-16">
          <Delivered title="Your link is ready" subtitle={`${money} is held safely for 7 days. Whoever opens the link can collect it.`}>
            <View className="gap-2">
              <Pressable
                onPress={() => Linking.openURL(`https://wa.me/?text=${encodeURIComponent(`${text} ${link.url}`)}`).catch(() => {})}
                accessibilityRole="button"
                className="h-14 flex-row items-center justify-center gap-2 rounded-full bg-good active:scale-[0.98]"
              >
                <Ico name="share" className="text-fun-ink" />
                <Text className="font-sans-semibold text-base text-fun-ink">Send on WhatsApp</Text>
              </Pressable>
              <Button kind="soft" onPress={() => Share.share({ message: `${text} ${link.url}` }).catch(() => {})}>Share another way</Button>
              <Button kind="ghost" onPress={() => (Clipboard.setStringAsync(link.url), setCopied(true))}>{copied ? 'Link copied ✓' : 'Copy link'}</Button>
              <Pressable onPress={() => router.replace('/home' as Href)} accessibilityRole="button" className="h-14 items-center justify-center">
                <Text className="font-sans-semibold text-base text-muted">Done</Text>
              </Pressable>
            </View>
          </Delivered>
        </View>
      </Screen>
    )
  }

  if (status) {
    return (
      <Screen scroll={false}>
        <View className="flex-1 items-center justify-center gap-5">
          <View className="size-28 items-center justify-center">
            <Avatar name={mode === 'link' ? 'Link' : person?.name} size={88} plain={mode !== 'link' && !!person && !person.name} />
            <View className="absolute inset-0 items-center justify-center">
              <ActivityIndicator size={112} color={brand} />
            </View>
          </View>
          <Text className="font-display text-6xl text-ink" style={{ fontVariant: ['tabular-nums'] }}>{formatMoney(units, currency)}</Text>
          <Text accessibilityLiveRegion="polite" className="font-sans text-base text-muted">{status}</Text>
        </View>
      </Screen>
    )
  }

  return (
    <Screen
      title="Pay"
      back="/home"
      footer={
        <Button disabled={!ready} onPress={send}>
          {mode === 'link' ? (units > 0n ? `Create link for ${formatMoney(units, currency)}` : 'Enter an amount') : 'Send now'}
        </Button>
      }
    >
      <Tabs value={mode} options={MODES} onChange={(m) => (setMode(m), setErr(''))} />

      {mode === 'person' ? (
        picking || !person ? (
          picking ? (
            <View>
              <PersonPicker onPick={setPerson} />
              {/* scan → /send?to=… (scan.tsx replaces itself), so replace here too: one Pay screen in history */}
              <Pressable
                onPress={() => router.replace('/scan')}
                accessibilityRole="button"
                accessibilityLabel="Scan a code to pay"
                className="absolute right-0 top-0 size-9 items-center justify-center rounded-full bg-surface-2 active:scale-95"
              >
                <Ico name="scan" size={18} className="text-ink" />
              </Pressable>
            </View>
          ) : <Text className="font-sans text-sm text-muted">{toAddr ? 'Finding them…' : `Finding @${to}…`}</Text>
        ) : (
          <PersonCard person={person} who={who} onChange={() => (setPerson(null), setPicking(true))} />
        )
      ) : (
        <View className="rounded-[28px] bg-brand-soft px-5 py-4">
          <Text className="font-sans text-sm text-ink">
            For someone not on Kin yet. We&apos;ll hold the money safely and give you a link for WhatsApp. Not collected in 7 days? You can take it back.
          </Text>
        </View>
      )}

      <View className="items-center gap-2 py-2">
        <Text className="font-sans-medium text-sm text-muted">Amount in {currency}</Text>
        <Text numberOfLines={1} adjustsFontSizeToFit className="font-display text-7xl text-ink" style={{ fontVariant: ['tabular-nums'], lineHeight: 88, height: 96 }}>
          <Text className="text-5xl text-muted">{symbol}</Text>
          {amount ? amount : <Text className="text-muted opacity-50">0</Text>}
        </Text>
        {currency !== 'USD' && units > 0n ? <Text className="font-sans text-sm text-muted">≈ {formatMoney(units, 'USD')}</Text> : null}
        {fx ? (
          <Text className="text-center font-sans text-xs text-muted">
            {`1 dollar = ${local(fx.now, currency)} today, ${Math.abs(fx.vsAvg).toFixed(1)}% ${fx.vsAvg >= 0 ? 'better' : 'worse'} than the 30-day average · Data by CoinGecko`}
          </Text>
        ) : null}
        {tooLow ? <Text className="font-sans text-sm text-bad">Not enough in your balance ({formatMoney(balance.data!, currency)}).</Text> : null}
      </View>

      <Keypad value={amount} onChange={setAmount} />

      <Field placeholder="Add a note" value={note} maxLength={80} onChangeText={setNoteText} className="text-center" accessibilityLabel="Note" />

      <View className="gap-2">
        <Text className="font-sans-medium text-sm text-muted">Category</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-5" contentContainerClassName="gap-2 px-5" accessibilityRole="radiogroup" accessibilityLabel="Category">
          {CATEGORIES.map((c) => {
            const on = cat === c.id
            return (
              <Pressable
                key={c.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                onPress={() => setCat(on ? null : c.id)}
                className={`h-11 flex-row items-center gap-1.5 rounded-full px-4 active:scale-95 ${on ? 'bg-ink' : 'bg-surface-2'}`}
              >
                <Ico name={c.icon} size={18} className={on ? 'text-bg' : 'text-muted'} />
                <Text className={`font-sans-semibold text-sm ${on ? 'text-bg' : 'text-muted'}`}>{c.label}</Text>
              </Pressable>
            )
          })}
        </ScrollView>
      </View>

      <ErrorText>{err}</ErrorText>
    </Screen>
  )
}

/** Chosen person: avatar, @name (or short account + copy for someone not on Kin), Change. */
function PersonCard({ person, who, onChange }: { person: Person; who: string; onChange: () => void }) {
  const [copied, setCopied] = useState(false)
  return (
    <View className="gap-2">
      <View className="flex-row items-center gap-3 rounded-[28px] border border-line bg-surface p-3">
        <Avatar name={person.name} size={48} plain={!person.name} />
        <View className="flex-1">
          <Text className="font-sans text-xs text-muted">To</Text>
          <Text className="font-sans-semibold text-base text-ink">{who}</Text>
        </View>
        {!person.name ? (
          <Pressable
            onPress={() => Clipboard.setStringAsync(person.address).then(() => setCopied(true))}
            accessibilityRole="button"
            accessibilityLabel="Copy account code"
            className="size-11 items-center justify-center rounded-full active:bg-surface-2"
          >
            <Ico name={copied ? 'check' : 'copy'} className={copied ? 'text-good' : 'text-muted'} />
          </Pressable>
        ) : null}
        <Pressable onPress={onChange} accessibilityRole="button" className="h-11 justify-center rounded-full px-4 active:bg-brand-soft">
          <Text className="font-sans-semibold text-sm text-brand">Change</Text>
        </Pressable>
      </View>
      {!person.name ? <Text className="px-3 font-sans text-sm text-muted">Not on Kin yet. Double-check the account code.</Text> : null}
    </View>
  )
}
