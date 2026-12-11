import Constants from 'expo-constants'
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { router } from 'expo-router'
import { useState } from 'react'
import { Pressable, Switch, Text, View } from 'react-native'
import { useCSSVariable } from 'uniwind'
import { MyKinko } from '../../components/kinko/PersonKinko'
import { Band, Button, Card, CoinGeckoNote, Ico, IconTile, Row, Screen } from '../../components/ui'
import { signOut, useAccount } from '../../lib/chain/account'
import { FX, getCurrency } from '../../lib/chain/money'
import { useRates } from '../../lib/rates'
import { setPrivate, usePrivate } from '../../lib/ui/privacy'

// Me (web app/(tabs)/me): Kinko + @name, My QR, privacy, currency with live rates, more, remove from phone.
const CURRENCIES: [string, string][] = [
  ['USD', 'US dollar'], ['INR', 'Indian rupee'], ['PHP', 'Philippine peso'], ['MXN', 'Mexican peso'],
  ['NGN', 'Nigerian naira'], ['AED', 'UAE dirham'], ['GBP', 'British pound'], ['EUR', 'Euro'],
]
const rateOf = (c: string) => new Intl.NumberFormat(undefined, { style: 'currency', currency: c, maximumFractionDigits: 2 }).format(FX[c] ?? 1)
const Chev = () => <Ico name="chevron" className="text-muted" />

export default function Me() {
  const { profile } = useAccount()
  useRates() // re-renders with live FX
  const hidden = usePrivate()
  // ponytail: local state; other screens read getCurrency() on their next render.
  const [currency, setCurrency] = useState(getCurrency)
  const [copied, setCopied] = useState(false)
  const [confirmOut, setConfirmOut] = useState(false)
  const [brand, line] = useCSSVariable(['--color-brand', '--color-line']) as string[]
  const handle = profile?.name

  function pick(c: string) {
    localStorage.setItem('kin.currency', c) // same key money.ts getCurrency() reads
    setCurrency(c)
    Haptics.selectionAsync().catch(() => {})
  }

  async function copy() {
    if (!handle) return
    await Clipboard.setStringAsync(`@${handle}`)
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const toggle = (value: boolean, onChange: (v: boolean) => void, label: string) => (
    <Switch value={value} onValueChange={onChange} trackColor={{ true: brand, false: line }} accessibilityLabel={label} />
  )

  return (
    <Screen wide title="Me" back="/home">
      <View className="items-center gap-3 px-5 pb-4">
        <MyKinko size={140} mood="happy" />
        {handle ? (
          <View className="max-w-full flex-row items-center gap-2">
            <Text numberOfLines={1} className="shrink font-display text-4xl leading-[44px] text-ink">@{handle}</Text>
            <Pressable onPress={copy} accessibilityRole="button" accessibilityLabel="Copy your Kin name" className="size-11 items-center justify-center rounded-full bg-surface-2 active:opacity-70">
              <Ico name={copied ? 'check' : 'copy'} size={18} className={copied ? 'text-good' : 'text-muted'} />
            </Pressable>
            <Pressable onPress={() => router.push('/receive')} accessibilityRole="button" accessibilityLabel="My QR" className="size-11 items-center justify-center rounded-full bg-surface-2 active:opacity-70">
              <Ico name="qr" size={18} className="text-muted" />
            </Pressable>
          </View>
        ) : (
          <Text className="font-display text-4xl text-ink">Your account</Text>
        )}
        <Text className="font-sans text-sm text-muted">{copied ? 'Copied' : 'Family pays you with this name'}</Text>
      </View>

      <Row href="/receive" icon={<IconTile name="qr" size={44} />} title="My QR" sub="Scan to pay me" trail={<Chev />} />

      <Band>Privacy</Band>
      <Row title="Hide amounts" sub="Your balance shows as •••• — tap it to peek" trail={toggle(hidden, setPrivate, 'Hide amounts')} />

      <Band>Show my money in</Band>
      {CURRENCIES.map(([c, label]) => (
        <Row
          key={c}
          onPress={() => pick(c)}
          title={label}
          sub={c === 'USD' ? 'Your balance is kept in US dollars' : `$1 = ${rateOf(c)}`}
          trail={c === currency ? <Ico name="check" size={22} className="text-brand" /> : null}
        />
      ))}
      <View className="px-5 pb-3">
        <CoinGeckoNote />
      </View>

      <Band>More</Band>
      <Row href="/money" icon={<IconTile name="money" size={44} />} title="Your money" sub="Everything in one place" trail={<Chev />} />
      <Row href="/requests" icon={<IconTile name="request" size={44} />} title="Requests" sub="Money asked for and owed" trail={<Chev />} />
      <Row href="/rates" icon={<IconTile name="bell" size={44} />} title="Rate alerts" sub="Know when the rate is good" trail={<Chev />} />
      <Row href="/test-money" icon={<IconTile name="gift" size={44} />} title="Get test money" sub="Free practice money to try Kin" trail={<Chev />} />
      {/* Explore goes under them in history, so their back button lands on Explore. */}
      <Row onPress={() => (router.push('/explore'), router.push('/practice'))} icon={<IconTile name="sparkle" size={44} />} title="Practice trading" sub="Live prices, pretend money" trail={<Chev />} />
      <Row onPress={() => (router.push('/explore'), router.push('/trade'))} icon={<IconTile name="dollar" size={44} />} title="Trade" sub="Solana tokens, real money" trail={<Chev />} />

      <View className="gap-2 px-5 pt-4">
        {confirmOut ? (
          <Card>
            <Text className="font-sans text-sm text-ink">Remove Kin from this phone? Your money stays safe — sign in again anytime.</Text>
            <View className="flex-row gap-2">
              <View className="flex-1">
                <Button kind="ghost" title="Keep" onPress={() => setConfirmOut(false)} />
              </View>
              <View className="flex-1">
                <Button title="Remove" onPress={() => signOut().finally(() => router.replace('/'))} />
              </View>
            </View>
          </Card>
        ) : (
          <Pressable onPress={() => setConfirmOut(true)} accessibilityRole="button" className="h-12 items-center justify-center active:opacity-60">
            <Text className="font-sans-semibold text-sm text-bad">Remove Kin from this phone</Text>
          </Pressable>
        )}
        <Text className="text-center font-sans text-xs text-muted">Kin {Constants.expoConfig?.version ?? ''}</Text>
      </View>
    </Screen>
  )
}
