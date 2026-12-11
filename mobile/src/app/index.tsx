import { Redirect, router } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { Pressable, Text, TextInput, View } from 'react-native'
import { useCSSVariable } from 'uniwind'
import { Kinko } from '../components/kinko/Kinko'
import { Landing } from '../components/me/Landing'
import { Button, ErrorText, Field, inputClass, Screen } from '../components/ui'
import { connect, setName, useAccount } from '../lib/chain/account'
import { API_URL } from '../lib/chain/chain'
import { humanError } from '../lib/chain/errors'
import { HANDLE_RE, nameOf, resolveName } from '../lib/chain/names'
import { claimName } from '../lib/chain/tx'
import { loadBloom } from '../lib/social/bloom'

// Welcome (web app/page.tsx + core/Onboard.tsx): landing → first name → connect (Mobile Wallet Adapter opens
// the wallet app) → pick @name (one confirmed payment) → Home. "I already have Kin" = connect straight away.
type Check = 'idle' | 'checking' | 'free' | 'taken'

const suggest = (name: string) => name.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20)

export default function Welcome() {
  const { profile, ready } = useAccount()
  const [step, setStep] = useState<'landing' | 'name'>('landing')
  const [first, setFirst] = useState('')
  const [handle, setHandle] = useState('')
  const [check, setCheck] = useState<Check>('idle')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const seq = useRef(0)
  const maybeTaken = useRef<((h: string) => boolean) | null>(null)
  const muted = useCSSVariable('--color-muted')

  // Taken-names filter: a miss means free with no lookup. Any failure → lookup per name as before.
  useEffect(() => {
    fetch(`${API_URL}/api/names/bloom`)
      .then((r) => (r.ok ? r.json() : null))
      .then((f) => f && (maybeTaken.current = loadBloom(f)))
      .catch(() => {})
  }, [])

  if (!ready) return null
  if (profile?.name) return <Redirect href="/(tabs)/home" />

  function onHandle(v: string) {
    const h = v.toLowerCase().replace(/^@/, '').replace(/\s/g, '')
    setHandle(h)
    setErr('')
    const n = ++seq.current
    if (!HANDLE_RE.test(h)) return setCheck('idle')
    if (maybeTaken.current && !maybeTaken.current(h)) return setCheck('free')
    setCheck('checking')
    resolveName(h)
      .then((a) => n === seq.current && setCheck(a ? 'taken' : 'free'))
      .catch(() => n === seq.current && setCheck('idle'))
  }

  async function onConnect() {
    setBusy(true)
    setErr('')
    try {
      const p = await connect()
      if (first.trim()) onHandle(suggest(first))
      const name = await nameOf(p.address).catch(() => '')
      if (name) setName(name)
    } catch (e) {
      setErr(humanError(e))
    } finally {
      setBusy(false)
    }
  }

  async function onClaim() {
    if (!profile) return
    setBusy(true)
    setErr('')
    try {
      await claimName(handle)
      setName(handle)
    } catch (e) {
      // Already has a name (set up earlier) → keep it; name just got taken → say so.
      const existing = await nameOf(profile.address).catch(() => '')
      if (existing) setName(existing)
      else {
        const taken = await resolveName(handle).catch(() => null)
        setErr(taken ? 'Someone just took that name. Try another.' : humanError(e))
        if (taken) setCheck('taken')
      }
    } finally {
      setBusy(false)
    }
  }

  // Connected, no name yet → claim one.
  if (profile) {
    const hint = {
      idle: handle && !HANDLE_RE.test(handle) ? '3–20 letters, numbers or _' : 'Family finds you by this name.',
      checking: 'Checking…',
      free: `@${handle} is yours to take ✓`,
      taken: `@${handle} is taken. Try another.`,
    }[check]
    return (
      <Screen
        footer={
          <>
            <Button busy={busy} disabled={check !== 'free'} onPress={onClaim} title={`Continue as @${handle || '…'}`} />
            {busy ? <Text className="text-center font-sans text-sm text-muted">Confirm in Phantom, then saving @{handle}…</Text> : null}
            <Button kind="ghost" title="Get test money" onPress={() => router.push('/test-money')} />
          </>
        }
      >
        <View className="flex-row items-end gap-3 pt-6">
          <Kinko size={56} mood="happy" />
          <Text className="flex-1 font-display text-4xl leading-[40px] text-ink">Pick your Kin name</Text>
        </View>
        <View className="gap-1.5">
          <Text className="font-sans-medium text-sm text-muted">Your name on Kin</Text>
          <View className="justify-center">
            <TextInput
              className={`${inputClass} pl-9`}
              value={handle}
              onChangeText={onHandle}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={20}
              autoFocus
              placeholderTextColor={String(muted)}
              accessibilityLabel="Your name on Kin"
            />
            <Text className="absolute left-4 font-sans text-base text-muted" pointerEvents="none">@</Text>
          </View>
          <Text className={`font-sans text-xs ${check === 'taken' ? 'text-bad' : check === 'free' ? 'text-good' : 'text-muted'}`}>{hint}</Text>
        </View>
        <ErrorText>{err}</ErrorText>
      </Screen>
    )
  }

  if (step === 'name')
    return (
      <Screen
        footer={
          <>
            <Button busy={busy} disabled={!first.trim()} onPress={onConnect} title="Continue" />
            {busy ? <Text className="text-center font-sans text-sm text-muted">Confirm in Phantom to continue…</Text> : null}
          </>
        }
      >
        <View className="flex-row items-end gap-3 pt-6">
          <Kinko size={56} mood="happy" />
          <Text className="flex-1 font-display text-4xl leading-[40px] text-ink">What should family call you?</Text>
        </View>
        <Field label="First name" value={first} onChangeText={setFirst} autoComplete="given-name" maxLength={40} autoFocus />
        <Text className="font-sans text-sm text-muted">Kin works with the Phantom app on this phone. Only you can move your money.</Text>
        <ErrorText>{err}</ErrorText>
      </Screen>
    )

  return (
    <Screen
      footer={
        <>
          <ErrorText>{err}</ErrorText>
          <Button title="Get started" onPress={() => (setErr(''), setStep('name'))} />
          <Pressable onPress={onConnect} disabled={busy} accessibilityRole="button" className={`h-12 items-center justify-center ${busy ? 'opacity-40' : 'active:opacity-60'}`}>
            <Text className="font-sans-semibold text-sm text-muted">{busy ? 'Opening Phantom…' : 'I already have Kin'}</Text>
          </Pressable>
        </>
      }
    >
      <Landing />
    </Screen>
  )
}
