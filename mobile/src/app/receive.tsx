import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { router } from 'expo-router'
import { useState } from 'react'
import { Pressable, Share, Text, TextInput, View } from 'react-native'
import { useCSSVariable } from 'uniwind'
import { PayQr } from '../components/core/PayQr'
import { whatsApp } from '../components/receive/PayCode'
import { Button, Card, CoinGeckoNote, inputClass, Screen } from '../components/ui'
import { connect, useAccount } from '../lib/chain/account'
import { formatMoney, fromLocal } from '../lib/chain/money'
import { shortAddr } from '../lib/chain/names'
import { walletUri } from '../lib/chain/walletUri'
import { payLink } from '../lib/links/payLink'
import { useRates } from '../lib/rates'
import { useCurrencySymbol } from '../lib/ui/useCurrencySymbol'

const SCAN_LINE = 'Scan with Kin or any money app'
const done = () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})

/** My QR (web app/receive): QR + share link so people can pay me; optional amount prefills their Pay screen. */
export default function Receive() {
  useRates()
  const { profile } = useAccount()
  const symbol = useCurrencySymbol()
  const muted = useCSSVariable('--color-muted')
  const [amount, setAmount] = useState('')
  const [copied, setCopied] = useState(false)
  const [addrCopied, setAddrCopied] = useState(false)
  const units = /^\d{1,9}(\.\d{0,2})?$/.test(amount) && Number(amount) > 0 ? fromLocal(amount) : 0n
  const handle = profile?.name

  if (!profile || !handle)
    return (
      <Screen title="My QR" back="/home">
        <Card className="items-center">
          <Text className="text-center font-sans text-base text-ink">{profile ? 'Pick a Kin name first so family can find you.' : 'Open your account to get your QR.'}</Text>
          <Button kind="soft" title={profile ? 'Pick my name' : 'Open my account'} onPress={() => (profile ? router.replace('/') : connect().catch(() => {}))} />
        </Card>
      </Screen>
    )

  const url = payLink(handle, units)
  const shareText = units ? `Pay me ${formatMoney(units)} on Kin: @${handle}` : `Pay me on Kin: @${handle}`

  async function copyLink() {
    await Clipboard.setStringAsync(url)
    setCopied(true)
    done()
  }

  async function copyAddress() {
    await Clipboard.setStringAsync(profile!.address)
    setAddrCopied(true)
    done()
  }

  return (
    <Screen
      title="My QR"
      back="/home"
      footer={
        <>
          <Button title="Share my QR" onPress={() => Share.share({ message: `${shareText} ${url}` })} />
          <View className="flex-row gap-2">
            <View className="flex-1">
              <Button kind="secondary" title="WhatsApp" onPress={() => whatsApp(`${shareText} ${url}`)} />
            </View>
            <View className="flex-1">
              <Button kind="secondary" title={copied ? 'Copied ✓' : 'Copy link'} onPress={copyLink} />
            </View>
          </View>
        </>
      }
    >
      <View className="items-center rounded-[32px] border border-line bg-surface p-6">
        <Text numberOfLines={1} className="font-display text-4xl leading-[44px] text-ink">@{handle}</Text>
        <Text className="mt-1 font-sans text-sm text-muted">{units ? `Pay ${formatMoney(units)}` : 'Pay me'}</Text>
        {/* ponytail: white behind the code on purpose, scanners need a light quiet zone in dark mode too */}
        <View className="mt-5 overflow-hidden rounded-3xl">
          <PayQr text={walletUri(profile.address, units)} label={`QR code to pay @${handle}`} size={248} />
        </View>
        <Text className="mt-3 font-sans text-sm text-muted">{SCAN_LINE}</Text>
        <Pressable onPress={copyAddress} accessibilityRole="button" className="mt-2 min-h-11 items-center rounded-full px-4 py-1 active:bg-brand-soft">
          <Text className="font-sans-semibold text-sm text-brand">{addrCopied ? 'Copied ✓' : 'Copy account code'}</Text>
          <Text className="font-mono text-xs text-muted">{shortAddr(profile.address)}</Text>
        </Pressable>
      </View>

      <View className="gap-1.5">
        <Text className="font-sans-medium text-sm text-muted">Ask for an amount (optional)</Text>
        <View className="justify-center">
          <TextInput
            className={`${inputClass} pl-10`}
            keyboardType="decimal-pad"
            placeholder="0.00"
            placeholderTextColor={String(muted)}
            value={amount}
            accessibilityLabel="Ask for an amount"
            onChangeText={(v) => /^\d{0,9}(\.\d{0,2})?$/.test(v) && (setAmount(v), setCopied(false))}
          />
          <Text pointerEvents="none" className="absolute left-4 font-sans-semibold text-base text-muted">{symbol}</Text>
        </View>
      </View>
      <CoinGeckoNote />
    </Screen>
  )
}
