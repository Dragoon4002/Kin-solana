import { router, type Href } from 'expo-router'
import * as Speech from 'expo-speech'
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition'
import { useEffect, useRef, useState } from 'react'
import { Animated, Modal, Pressable, Text, View } from 'react-native'
import { useCSSVariable } from 'uniwind'
import { readToken, useAccount } from '../../lib/chain/account'
import { getBalance } from '../../lib/chain/activity'
import { localAmount } from '../../lib/links/payLink'
import { listMandates } from '../../lib/chain/mandates'
import { PLACES, places } from '../../lib/chain/overview'
import { listCircles, listEscrows, listPots, listStreams } from '../../lib/chain/programs'
import { walletTokens } from '../../lib/chain/tokens'
import { currencySymbol, formatMoney, getCurrency } from '../../lib/chain/money'
import { cgData, grown, pastPrices, TOKENS, type Coin } from '../../lib/market'
import { local } from '../../lib/rates'
import { usePrivate } from '../../lib/ui/privacy'
import { COIN_NAMES, HINTS, SCREENS, matchPerson, missing, nameVariants, parse, type Intent } from '../../lib/voice/intent'
import { resolveName } from '../../lib/chain/names'
import { cachedContacts, listContacts } from '../../lib/social/contacts'
import { agoText, say } from '../../lib/voice/say'
import { CoinGeckoNote, Ico } from '../ui'

// Home voice assistant: tap mic → on-device speech-to-text → keyword intent → read data or open a pre-filled screen → speak the reply.
// Never signs or sends: money screens open for the person to check and approve in their wallet.

type Reply = { text: string; cg?: boolean; chips?: boolean; href?: Href; link?: string }
const BARS = [0.5, 0.8, 1, 0.65, 0.9, 0.55, 0.85, 0.6]
const SYM = (id: string) => COIN_NAMES[id]?.[0] ?? id
const OFFLINE_ASKED = 'kin.voice.offline-asked'
const BUBBLE_SHADOW = { shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 12 }
// ponytail: sub-1 prices (BONK) keep 3 significant digits; 2 decimals would read "₹0.00"
/** "8 years ago", or how far CoinGecko's history really goes when the coin is younger than asked ("4 years ago, its first price"). */
const reach = (prices: [number, number][], asked: number) => {
  const got = prices.length > 1 ? Math.round((prices.at(-1)![0] - prices[0][0]) / 86_400_000) : asked
  return got < asked * 0.9 ? `${agoText(got)} (its first price on CoinGecko)` : agoText(asked)
}
const price = (n: number) => (n >= 1 ? local(n) : `${currencySymbol()}${n.toPrecision(3)}`)

export function Voice() {
  const me = useAccount().profile?.address
  const hidden = usePrivate()
  const [listening, setListening] = useState(false)
  const [heard, setHeard] = useState('')
  const [reply, setReply] = useState<Reply | null>(null)
  const pill = useRef<React.ComponentRef<typeof View>>(null)
  const [at, setAt] = useState<{ x: number; y: number } | null>(null) // pill's bottom-centre on screen (bubble anchor)
  const pending = useRef<Intent | null>(null)
  const onDevice = useRef(true)
  const [available] = useState(() => ExpoSpeechRecognitionModule.isRecognitionAvailable()) // no speech service (e.g. no Google) → no mic
  const level = useRef(new Animated.Value(0)).current
  const brand = String(useCSSVariable('--color-brand'))

  useEffect(() => () => {
    Speech.stop()
    ExpoSpeechRecognitionModule.abort()
  }, [])

  /** Show (unless leaving Home for another screen) and speak. */
  const answer = (r: Reply, leaving = false) => {
    setReply(leaving ? null : r)
    try {
      Speech.speak(r.text, { language: 'en-IN' }) // no TTS voice → the text above still shows
    } catch {}
  }

  /** Spoken name → @name to use: a saved person (exact, family nickname, or sounds-alike "Rabi" → ravi), else an onchain
   *  @name that exists. People come from the device cache, or a fetch only when a read session exists (never a wallet prompt). */
  async function person(spoken: string): Promise<string | undefined> {
    const book = cachedContacts() ?? (readToken() ? await listContacts().catch(() => null) : null)
    const hit = matchPerson(spoken, [...(book?.contacts ?? []), ...(book?.recents ?? [])])
    if (hit) return hit.name // the book never lists me
    for (const v of nameVariants(spoken)) {
      const a = await resolveName(v).catch(() => null)
      if (a && a !== me) return v // saying your own name isn't a recipient
    }
  }

  async function run(i: Intent) {
    const need = missing(i)
    pending.current = need ? i : null
    const cur = i.cur ?? getCurrency() // said currency ("500 rupees") wins; screens convert to the phone's
    const money = i.amount ? local(i.amount, cur) : ''
    if (need) return answer({ text: say.ask(i.kind, need, i.kind === 'buy' ? SYM(i.coin ?? '') : i.to ?? money) })
    const q = `amount=${i.amount}&cur=${cur}`
    switch (i.kind) {
      case 'open': {
        if (i.screen?.startsWith('/practice') || i.screen === '/perps') {
          // Paper trading (no wallet): coin page / perps open with side, amount and leverage filled in.
          const amt = i.amount ? localAmount(String(i.amount), cur) : ''
          const perps = i.screen === '/perps'
          const fill = perps ? { asset: i.coin && SYM(i.coin), side: i.side, lev: i.lev, size: amt } : { side: i.side, amount: amt }
          const qs = String(new URLSearchParams(Object.fromEntries(Object.entries(fill).flatMap(([k, v]) => (v ? [[k, String(v)]] : [])))))
          router.push(`${i.screen}${qs ? `?${qs}` : ''}` as Href)
          const what = [i.side, amt && local(Number(amt)), i.coin && SYM(i.coin), i.lev && `${i.lev}x`].filter(Boolean).join(' ')
          return answer({ text: `Opening ${perps ? 'Practice perps' : 'Practice'}${what ? `: ${what}` : ''}. It's pretend money.` }, true)
        }
        const [, route, name] = SCREENS.find(([, r]) => r === i.screen)!
        // Pre-fill the screen's create form; the person still checks it and taps Create → wallet approves.
        const book = cachedContacts()
        const to = i.to && `@${matchPerson(i.to, [...(book?.contacts ?? []), ...(book?.recents ?? [])])?.name ?? i.to.replace(/^@/, '')}`
        const amount = i.amount ? localAmount(String(i.amount), cur) : '' // screens take the phone's currency
        const fill = { coin: i.coin, dir: i.dir, price: i.price, every: i.every, en: i.everyN, fn: i.forN, fu: i.forUnit, label: i.label, count: i.count, to: to?.slice(1), amount }
        const qs = String(new URLSearchParams(Object.fromEntries(Object.entries(fill).flatMap(([k, v]) => (v ? [[k, String(v)]] : [])))))
        router.push((qs ? `${route}?${qs}` : route) as Href)
        const what = say.filled({ label: i.label, sym: i.coin && SYM(i.coin), price: i.price, dir: i.dir, money: amount && local(Number(amount)), every: i.every, to, count: i.count })
        return answer({ text: say.screen(name, what, route) }, true)
      }
      case 'request': {
        const name = i.to ? await person(i.to) : undefined
        if (i.to && !name) {
          pending.current = { ...i, to: undefined }
          return answer({ text: say.noPerson(i.to.replace(/^@/, '')) })
        }
        i = { ...i, to: name ? `@${name}` : undefined }
        const amt = i.amount ? localAmount(String(i.amount), cur) : '' // request screen takes the phone's currency
        router.push(`/request?${new URLSearchParams({ ...(i.to ? { to: i.to.replace(/^@/, '') } : {}), ...(amt ? { amount: amt } : {}) })}` as Href)
        return answer({ text: say.request(money, i.to) }, true)
      }
      case 'quiz':
        router.push('/quiz')
        return answer({ text: say.quiz }, true)
      case 'send':
      case 'gift': {
        const name = await person(i.to!)
        if (!name) {
          pending.current = { ...i, to: undefined }
          return answer({ text: say.noPerson(i.to!.replace(/^@/, '')) })
        }
        router.push(`/${i.kind}?to=${encodeURIComponent(`@${name}`)}&${q}` as Href)
        return answer({ text: say.open(i.kind, money, `@${name}`) }, true)
      }
      case 'buy':
        if (!TOKENS.some((t) => t.cg === i.coin && t.cg !== 'usd-coin')) return answer({ text: say.cantBuy(SYM(i.coin!)) })
        router.push(`/swap?buy=${i.coin}&${q}` as Href)
        return answer({ text: say.open('buy', money, SYM(i.coin!)) }, true)
      case 'balance':
        if (hidden) return answer({ text: say.hidden })
        if (!me) return answer({ text: say.connect })
        return answer({ text: say.balance(formatMoney(await getBalance(me))) })
      case 'portfolio': {
        if (hidden) return answer({ text: say.hidden })
        if (!me) return answer({ text: say.connect })
        const none = () => undefined
        const [balance, pots, streams, circles, escrows, mandates, wallet] = await Promise.all([
          getBalance(me).catch(none), listPots(me).catch(none), listStreams(me).catch(none), listCircles(me).catch(none),
          listEscrows(me).then((r) => r.escrows).catch(none), listMandates(me).catch(none), walletTokens(me).catch(none),
        ])
        const parts = places({ balance, pots, streams, circles, escrows, mandates }, me)
        const total = parts.reduce((a, p) => a + p.yours, 0n)
        const coming = parts.reduce((a, p) => a + p.coming, 0n)
        const where = PLACES.flatMap((n, k) => (parts[k].yours > 0n ? [`${n.toLowerCase()} ${formatMoney(parts[k].yours)}`] : []))
        // Mainnet tokens CoinGecko knows, valued in local money, biggest first; the rest just counted.
        const main = wallet?.mainnet ?? []
        const ids = [...new Set(main.flatMap((h) => (h.cg ? [h.cg] : [])))]
        const mk = ids.length ? await cgData<Coin[]>(`coins/markets?vs_currency=${getCurrency().toLowerCase()}&ids=${ids.join(',')}`).catch(() => []) : []
        const valued = main
          .flatMap((h) => {
            const p = mk.find((c) => c.id === h.cg)?.current_price
            return p === undefined ? [] : [{ h, v: h.amount * p }]
          })
          .sort((a, b) => b.v - a.v)
        const tokens = valued.slice(0, 5).map(({ h, v }) => `${h.amount.toLocaleString(undefined, { maximumFractionDigits: 4 })} ${h.symbol ?? SYM(h.cg!)} worth ${local(v)}`)
        return answer({
          text: say.portfolio(formatMoney(total), where, coming > 0n ? formatMoney(coming) : null, tokens, main.length - tokens.length),
          cg: tokens.length > 0,
          href: '/tokens',
          link: 'See Your money',
        })
      }
      case 'price': {
        if (i.since) {
          const prices = await pastPrices(i.coin!, getCurrency(), String(i.since))
          const [then, now] = [prices[0]?.[1] ?? 0, prices.at(-1)?.[1] ?? 0]
          return answer({ text: say.since(SYM(i.coin!), price(then), reach(prices, i.since), price(now), then ? (now / then - 1) * 100 : 0), cg: true })
        }
        const ids = [i.coin, i.coin2].filter(Boolean).join(',')
        const coins = await cgData<Coin[]>(`coins/markets?vs_currency=${getCurrency().toLowerCase()}&ids=${ids}&price_change_percentage=24h`)
        const c = coins.find((x) => x.id === i.coin)!
        const d = i.coin2 ? coins.find((x) => x.id === i.coin2) : undefined
        if (d) {
          const r = c.current_price / d.current_price
          return answer({ text: say.compare(SYM(c.id), price(c.current_price), SYM(d.id), price(d.current_price), r >= 10 ? Math.round(r).toLocaleString() : r.toPrecision(3)), cg: true })
        }
        return answer({ text: say.price(c.name, price(c.current_price), c.price_change_percentage_24h ?? 0), cg: true })
      }
      case 'whatif': {
        const put = i.amount ?? 1000
        const since = i.since ?? 365
        const prices = await pastPrices(i.coin!, cur, String(since))
        const now = grown(put, prices)
        return answer({
          text: say.whatif(local(put, cur), SYM(i.coin!), reach(prices, since), local(now, cur)),
          cg: true,
          href: `/whatif?coin=${i.coin}&days=${i.days ?? '365'}&amount=${put}` as Href, // screen has 1M/6M/1Y tabs: nearest
        })
      }
      default:
        return answer({ text: say.unknown, chips: true })
    }
  }

  const handle = (text: string) => {
    pill.current?.measureInWindow((x, y, w, h) => setAt({ x: x + w / 2, y: y + h })) // card may have scrolled since layout
    setReply({ text: 'Checking…' })
    const i = parse(text, pending.current)
    if (__DEV__) console.log('[voice]', JSON.stringify(text), JSON.stringify(i)) // debug builds only: heard text → intent
    run(i).catch(() => answer({ text: say.offline }))
  }

  useSpeechRecognitionEvent('result', (e) => {
    const t = e.results[0]?.transcript ?? ''
    setHeard(t)
    if (e.isFinal && t) handle(t)
  })
  useSpeechRecognitionEvent('end', () => {
    setListening(false)
    Animated.timing(level, { toValue: 0, duration: 150, useNativeDriver: true }).start()
  })
  useSpeechRecognitionEvent('volumechange', (e) =>
    Animated.timing(level, { toValue: Math.max(0, Math.min(1, e.value / 10)), duration: 100, useNativeDriver: true }).start())
  useSpeechRecognitionEvent('error', (e) => {
    // No on-device model for en-IN (or none at all) → retry once with the phone's default recognizer.
    if (onDevice.current && (e.error === 'language-not-supported' || e.error === 'service-not-allowed')) {
      onDevice.current = false
      return start()
    }
    const text =
      e.error === 'aborted' ? null
        : e.error === 'no-speech' || e.error === 'speech-timeout' ? "I didn't hear anything. Tap the mic and try again."
          : e.error === 'not-allowed' ? 'Kin needs the microphone to hear you. Allow it in Settings.'
            : e.error === 'network' ? 'Voice needs an internet connection on this phone. Try again online.'
              : "Voice isn't working right now. Try again."
    if (text) setReply({ text })
  })

  // First mic use: ask Android to fetch offline English (Android 13: its own dialog; 14+: downloads/queues).
  // Once per device; this tap still listens with whatever recognizer works now.
  async function offlineEnglish() {
    if (localStorage.getItem(OFFLINE_ASKED)) return
    localStorage.setItem(OFFLINE_ASKED, '1')
    try {
      const { installedLocales } = await ExpoSpeechRecognitionModule.getSupportedLocales({ androidRecognitionServicePackage: 'com.google.android.as' })
      if (!installedLocales.some((l) => l.toLowerCase().startsWith('en'))) await ExpoSpeechRecognitionModule.androidTriggerOfflineModelDownload({ locale: 'en-IN' })
    } catch {} // Android < 13 or no Google on-device service: online recognizer still works
  }

  function start() {
    ExpoSpeechRecognitionModule.start({
      lang: 'en-IN',
      interimResults: true,
      contextualStrings: HINTS, // nudge the recognizer toward coin names (BONK, JUP…) it otherwise mishears
      requiresOnDeviceRecognition: onDevice.current,
      volumeChangeEventOptions: { enabled: true, intervalMillis: 100 },
    })
  }

  async function toggle() {
    if (listening) return ExpoSpeechRecognitionModule.stop()
    Speech.stop()
    if (!(await ExpoSpeechRecognitionModule.requestPermissionsAsync()).granted)
      return setReply({ text: 'Kin needs the microphone to hear you. Allow it in Settings.' })
    onDevice.current &&= ExpoSpeechRecognitionModule.supportsOnDeviceRecognition()
    if (onDevice.current) void offlineEnglish()
    setHeard('')
    setReply(null)
    setListening(true)
    start()
  }

  if (!available) return null
  const close = () => {
    Speech.stop()
    setReply(null)
    setHeard('')
  }
  const leave = (href: Href) => {
    close()
    router.push(href)
  }
  return (
    <View className="items-center">
      <Pressable
        ref={pill}
        onPress={toggle}
        onLayout={() => pill.current?.measureInWindow((x, y, w, h) => setAt({ x: x + w / 2, y: y + h }))}
        accessibilityRole="button"
        accessibilityLabel={listening ? 'Stop listening' : 'Ask Kin with your voice'}
        accessibilityState={{ busy: listening }}
        className="h-14 flex-row items-center gap-3 rounded-full bg-surface px-1.5 active:scale-95"
        style={{ width: 170 }}
      >
        <View className={`size-11 items-center justify-center rounded-full ${listening ? 'bg-brand' : 'bg-surface-2'}`}>
          <Ico name="mic" size={20} className={listening ? 'text-brand-ink' : 'text-ink'} />
        </View>
        {listening ? (
          <View className="h-8 flex-1 flex-row items-center justify-center gap-1.5 pr-3">
            {BARS.map((f, k) => (
              <Animated.View
                key={k}
                style={{ backgroundColor: brand, width: 4, height: 28, borderRadius: 2, transform: [{ scaleY: level.interpolate({ inputRange: [0, 1], outputRange: [0.15, f] }) }] }}
              />
            ))}
          </View>
        ) : (
          <Text className="font-sans-semibold text-sm text-muted">Ask Kin</Text>
        )}
      </Pressable>

      {/* Reply bubble: floats under the pill over the rest of Home (the card clips its children, so it's a Modal). */}
      <Modal visible={!!reply} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
        <Pressable style={{ flex: 1 }} onPress={close} accessibilityLabel="Close">
          <View onStartShouldSetResponder={() => true} accessibilityLiveRegion="polite" className="gap-2 rounded-3xl bg-surface p-5 pt-4" style={{ position: 'absolute', left: 20, right: 20, top: (at?.y ?? 0) + 12, ...BUBBLE_SHADOW }}>
            {/* caret pointing at the mic */}
            <View className="bg-surface" style={{ position: 'absolute', width: 16, height: 16, top: -7, left: (at?.x ?? 0) - 20 - 8, transform: [{ rotate: '45deg' }] }} />
            <View className="flex-row items-start gap-3">
              <View className="min-w-0 flex-1 gap-1">
                {heard ? <Text numberOfLines={2} className="font-sans text-xs text-muted">{`“${heard}”`}</Text> : null}
                <Text className="font-sans-medium text-base text-ink">{reply?.text}</Text>
              </View>
              <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} className="size-8 items-center justify-center rounded-full bg-surface-2 active:scale-95">
                <Ico name="close" size={16} className="text-ink" />
              </Pressable>
            </View>
            {reply?.chips ? (
              <View className="flex-row flex-wrap gap-2">
                {([['Check a price', () => run({ kind: 'price', coin: 'solana' }).catch(() => answer({ text: say.offline }))],
                  ['What if', () => leave('/whatif')],
                  ['Send money', () => leave('/send')]] as const).map(([label, go]) => (
                  <Pressable key={label} onPress={go} accessibilityRole="button" className="h-11 justify-center rounded-full bg-surface-2 px-4 active:scale-95">
                    <Text className="font-sans-semibold text-sm text-ink">{label}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {reply?.href ? (
              <Pressable onPress={() => leave(reply.href!)} accessibilityRole="link" className="h-11 self-start justify-center rounded-full bg-surface-2 px-4 active:scale-95">
                <Text className="font-sans-semibold text-sm text-ink">{reply.link ?? 'See the chart'}</Text>
              </Pressable>
            ) : null}
            {reply?.cg ? <CoinGeckoNote /> : null}
          </View>
        </Pressable>
      </Modal>
    </View>
  )
}
