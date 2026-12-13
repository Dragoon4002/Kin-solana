import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Haptics from 'expo-haptics'
import { router } from 'expo-router'
import { useRef, useState } from 'react'
import { Linking, Pressable, Text, View } from 'react-native'
import { Kinko } from '../components/kinko/Kinko'
import { Button, CoinGeckoNote, Delivered, ErrorText, Field, Ico, Money, Screen } from '../components/ui'
import { WEB_URL } from '../lib/chain/chain'
import { humanError } from '../lib/chain/errors'
import { walletTarget } from '../lib/chain/walletUri'
import { collectLink, parseLink, readLink, type LinkInfo } from '../lib/links/claimLink'
import { kinTarget } from '../lib/links/scan'
import { useRates } from '../lib/rates'

type Claim = { id: LinkInfo['from']; key: string; info?: LinkInfo }
const NOT_KIN = "That's not a Kin code. Ask them to open My QR in Kin."

/** Scan to pay (web app/scan): camera reads a Kin or standard pay code → prefilled Pay; a claim link → collect here. */
export default function Scan() {
  const [perm, askPerm] = useCameraPermissions()
  const done = useRef(false)
  const [err, setErr] = useState('')
  const [pasted, setPasted] = useState('')
  const [torch, setTorch] = useState(false)
  const [claim, setClaim] = useState<Claim | null>(null)

  function handle(text: string) {
    if (done.current) return
    const wallet = walletTarget(text)
    const path = kinTarget(text, WEB_URL) ?? (wallet === 'other' ? null : wallet)
    if (wallet === 'other') return setErr("That code can't be paid from Kin.")
    if (!path) return setErr(NOT_KIN)
    if (path.startsWith('/claim')) {
      const link = parseLink(path.split('#')[1] ?? '')
      if (!link) return setErr(NOT_KIN)
      done.current = true
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      setClaim(link)
      readLink(link.id).then((info) => setClaim({ ...link, info }), (e) => setErr(humanError(e)))
      return
    }
    if (!['/send', '/chores', '/circle/join', '/pot/join', '/gift/open', '/packet/open'].some((p) => path.startsWith(p))) return setErr('Open that code in Kin on the web for now.') // ponytail: /invoice/new not on mobile yet
    done.current = true
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    router.replace(path as '/send')
  }

  if (claim) return <Collect claim={claim} loadErr={err} />

  return (
    <Screen
      title="Scan to pay"
      back="/home"
      footer={
        <>
          <Field placeholder="Or paste a code or link" autoCapitalize="none" autoCorrect={false} value={pasted} onChangeText={(v) => (setPasted(v), setErr(''))} />
          <Button kind="ghost" disabled={!pasted.trim()} onPress={() => handle(pasted)}>
            <Ico name="qr" />
            <Text className="font-sans-semibold text-base text-ink">Open code</Text>
          </Button>
        </>
      }
    >
      <View className="overflow-hidden rounded-[28px] border border-line bg-surface-2" style={{ aspectRatio: 3 / 4 }}>
        {perm?.granted ? (
          <>
            <CameraView
              style={{ flex: 1 }}
              facing="back"
              enableTorch={torch}
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={({ data }) => handle(data)}
            />
            <Pressable
              onPress={() => setTorch(!torch)}
              accessibilityRole="switch"
              accessibilityLabel="Flashlight"
              accessibilityState={{ checked: torch }}
              className={`absolute bottom-4 right-4 size-12 items-center justify-center rounded-full ${torch ? 'bg-ink' : 'bg-surface'}`}
            >
              <Ico name="torch" className={torch ? 'text-bg' : 'text-ink'} />
            </Pressable>
          </>
        ) : perm ? (
          <View className="flex-1 items-center justify-center gap-4 p-6">
            <Text className="text-center font-sans text-sm text-muted">Kin uses your camera only to read pay codes. Nothing is recorded or saved.</Text>
            {perm.canAskAgain ? (
              <Button kind="soft" title="Allow camera" onPress={askPerm} />
            ) : (
              <Button kind="soft" title="Open settings" onPress={() => Linking.openSettings()} />
            )}
          </View>
        ) : null}
      </View>
      <Text className="text-center font-sans text-sm text-muted">Point at someone&apos;s Kin QR. Their name and amount fill in for you.</Text>
      <ErrorText>{err}</ErrorText>
    </Screen>
  )
}

/** Claim link scanned: show the amount and collect it into my account. */
function Collect({ claim, loadErr }: { claim: Claim; loadErr: string }) {
  useRates()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [collected, setCollected] = useState(false)
  const info = claim.info
  const home = <Button kind="soft" title="Back home" onPress={() => router.replace('/(tabs)/home')} />

  async function collect() {
    setBusy(true)
    setErr('')
    try {
      await collectLink(claim.id, claim.key)
      setCollected(true)
    } catch (e) {
      setErr(humanError(e))
    } finally {
      setBusy(false)
    }
  }

  if (collected)
    return (
      <Screen scroll={false}>
        <Delivered title="Collected" subtitle="It’s in your balance.">
          {home}
        </Delivered>
      </Screen>
    )

  return (
    <Screen title="Collect" back="/home" footer={info?.settled ? home : <Button title="Collect this money" busy={busy} disabled={!info} onPress={collect} />}>
      <View className="items-center gap-3 pt-6">
        <Kinko size={120} mood={info?.settled ? 'calm' : 'celebrate'} />
        <Text className="text-center font-display text-4xl leading-[44px] text-ink">{info?.settled ? 'Already collected' : 'Someone sent you money'}</Text>
        <Text className="text-center font-sans text-base text-muted">
          {info?.settled ? 'This money was already collected or sent back.' : 'Collect it into your balance with one tap.'}
        </Text>
        {info && !info.settled ? <Money units={info.amount} size="xl" /> : null}
      </View>
      <ErrorText>{err || loadErr}</ErrorText>
      <CoinGeckoNote />
    </Screen>
  )
}
