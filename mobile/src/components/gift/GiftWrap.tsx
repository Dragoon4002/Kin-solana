import * as Clipboard from 'expo-clipboard'
import { useState } from 'react'
import { AccessibilityInfo, Animated, Easing, Linking, Pressable, Share, Text, TextInput, View } from 'react-native'
import { humanError } from '../../lib/chain/errors'
import { formatMoney, fromLocal } from '../../lib/chain/money'
import { useCurrencySymbol } from '../../lib/ui/useCurrencySymbol'
import { Choice, dateLabel, useNow } from '../programs/kit'
import { Avatar, Button, Countdown, ErrorText, Field, Ico, Rise, Screen, Tabs } from '../ui'
import { BOX_H, BoxFront, GiftPill, Lid, MAX_MSG, NoteFace, Paper, msgSize } from './GiftNote'
import { atTime, opensAt, WHEN, type When } from './opens'

// Send a gift (web components/gift/GiftWrap.tsx, plain version): the note IS the form (who, amount, message on the
// paper; when below) → Send gift → the note shrinks into the box, the lid lands → the box HOLDS closed until `send`
// resolves (the gift is held) → it flies off → "On its way". `send` throws → the note comes back with the error.
// Name gift = theirs from the start (never comes back). Gift link = whoever opens it from the date; the sender can
// take it back 60 days after the date if nobody did. No keeper on Solana: nothing opens by itself, they tap Open.

export type GiftMode = 'name' | 'link'
export type GiftDraft = { mode: GiftMode; to: string; amount: string; msg: string }
const MODES = [['name', 'To a Kin name'], ['link', 'As a gift link']] as const
const SLOW_MS = 2500
const PAPER_MUTED = '#756c61'
const BACK_DAYS = 60

type Props = {
  from: string
  /** Kin names starting with `prefix` (autocomplete). */
  suggest: (prefix: string) => string[]
  /** Before wrapping: error copy or null. */
  check: (d: GiftDraft) => Promise<string | null>
  /** Hold the gift; resolves with the share URL for a gift link. Throws → note opens again. */
  send: (d: GiftDraft, opensAt: number) => Promise<string | void>
  onClose: () => void
  /** Pre-filled draft (price-alert push: /gift?to=&amount=). */
  initial?: Partial<GiftDraft>
}

export function GiftWrap({ from, suggest, check, send, onClose, initial }: Props) {
  const now = useNow()
  const symbol = useCurrencySymbol()
  const [d, setD] = useState<GiftDraft>({ mode: 'name', to: '', amount: '', msg: '', ...initial })
  const set = (p: Partial<GiftDraft>) => setD((x) => ({ ...x, ...p }))
  const [when, setWhen] = useState<When>('day')
  const [picked, setPicked] = useState('')
  const [toFocus, setToFocus] = useState(false)
  const [err, setErr] = useState('')
  const [checking, setChecking] = useState(false)
  const [phase, setPhase] = useState<'note' | 'wrap' | 'done'>('note')
  const [slow, setSlow] = useState(false)
  const [sent, setSent] = useState({ opens: 0, link: '' })
  const [into] = useState(() => new Animated.Value(0))
  const [lid] = useState(() => new Animated.Value(0))
  const [fly] = useState(() => new Animated.Value(0))

  const name = d.mode === 'name'
  const opens = opensAt(when, now, picked)
  const ok = Number(d.amount) > 0 && (!name || d.to.length >= 3) && opens > now
  const hits = name && toFocus && d.to ? suggest(d.to).filter((p) => p !== d.to && p !== from).slice(0, 4) : []

  async function go() {
    setErr('')
    setChecking(true)
    const e = await check(d).catch((x: unknown) => humanError(x))
    setChecking(false)
    if (e) return setErr(e)
    const still = await AccessibilityInfo.isReduceMotionEnabled()
    const ms = (n: number) => (still ? 0 : n)
    const at = opensAt(when, Math.floor(Date.now() / 1000), picked) // fixed at the tap, so "2 min" counts from now
    ;[into, lid, fly].forEach((v) => v.setValue(0))
    setSlow(false)
    setPhase('wrap')
    const wrapped = new Promise<void>((r) =>
      Animated.sequence([
        Animated.timing(into, { toValue: 1, duration: ms(620), easing: Easing.bezier(0.55, 0, 0.8, 0.3), useNativeDriver: true }),
        Animated.spring(lid, { toValue: 1, friction: 6, tension: 90, useNativeDriver: true }),
      ]).start(() => r()),
    )
    const t = setTimeout(() => setSlow(true), SLOW_MS)
    try {
      const [link] = await Promise.all([send(d, at), wrapped])
      clearTimeout(t)
      setSent({ opens: at, link: link || '' })
      Animated.timing(fly, { toValue: 1, duration: ms(780), easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(() => setPhase('done'))
    } catch (x) {
      clearTimeout(t)
      setErr(humanError(x))
      setPhase('note')
    }
  }

  if (phase === 'done') return <OnItsWay mode={d.mode} to={d.to} msg={d.msg} opens={sent.opens} link={sent.link} onDone={onClose} />

  if (phase === 'wrap') {
    const stage = {
      transform: [
        { translateY: fly.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 8, -900] }) },
        { translateX: fly.interpolate({ inputRange: [0, 1], outputRange: [0, 40] }) },
        { rotate: fly.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-16deg'] }) },
        { scale: fly.interpolate({ inputRange: [0, 0.15, 1], outputRange: [1, 1.05, 0.4] }) },
      ],
    }
    const note = {
      transform: [
        { translateY: into.interpolate({ inputRange: [0, 1], outputRange: [0, 230] }) },
        { scale: into.interpolate({ inputRange: [0, 1], outputRange: [1, 0.45] }) },
        { rotate: into.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-3deg'] }) },
      ],
    }
    const box = { opacity: into, transform: [{ translateY: into.interpolate({ inputRange: [0, 1], outputRange: [70, 0] }) }] }
    const lidStyle = {
      opacity: lid.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 1] }),
      transform: [{ translateY: lid.interpolate({ inputRange: [0, 1], outputRange: [-150, 0] }) }, { rotate: lid.interpolate({ inputRange: [0, 1], outputRange: ['-10deg', '0deg'] }) }],
    }
    return (
      <Screen title="Send a gift" scroll={false} footer={<Text className="text-center font-sans text-sm text-muted" accessibilityLiveRegion="polite">{slow ? 'Almost there… approve it in your wallet.' : 'Wrapping your gift…'}</Text>}>
        <View className="flex-1 items-center justify-center">
          <Animated.View style={[{ width: 300, height: 470, alignItems: 'center' }, stage]} accessibilityLabel={`Gift: ${noteMoney(d.amount)}`}>
            <Animated.View style={[{ position: 'absolute', top: 0 }, note]}>
              <NoteFace to={name ? `@${d.to}` : 'Whoever opens it'} amount={noteMoney(d.amount)} msg={d.msg.trim()} from={from} />
            </Animated.View>
            <Animated.View style={[{ position: 'absolute', bottom: 0 }, box]}>
              <BoxFront />
            </Animated.View>
            <View style={{ position: 'absolute', bottom: BOX_H - 6 }}>
              <Lid style={lidStyle} />
            </View>
          </Animated.View>
        </View>
      </Screen>
    )
  }

  return (
    <Screen
      title="Send a gift"
      action={
        <Pressable onPress={onClose} accessibilityRole="button" className="h-11 justify-center px-2">
          <Text className="font-sans-semibold text-base text-muted">Cancel</Text>
        </Pressable>
      }
      footer={
        <>
          <ErrorText>{err}</ErrorText>
          <Button disabled={!ok} busy={checking} onPress={go}>Send gift</Button>
        </>
      }
    >
      <Tabs value={d.mode} options={MODES} onChange={(mode: GiftMode) => set({ mode })} />
      <View className="items-center">
        <Paper>
          <GiftPill />
          <Text className="font-mono text-[11px] font-bold tracking-[0.18em] text-paper-muted">A GIFT FOR</Text>
          {name ? (
            <TextInput
              accessibilityLabel="Who is it for?"
              placeholder="@name"
              placeholderTextColor={PAPER_MUTED}
              autoCapitalize="none"
              autoCorrect={false}
              value={d.to ? `@${d.to}` : ''}
              onChangeText={(v) => set({ to: v.replace(/[^a-z0-9_]/gi, '').toLowerCase() })}
              onFocus={() => setToFocus(true)}
              onBlur={() => setToFocus(false)}
              className="w-full text-center font-sans-bold text-xl text-paper-ink"
            />
          ) : (
            <Text className="font-sans-bold text-xl text-paper-ink">Whoever opens it</Text>
          )}
          {hits.length ? (
            <View className="w-full overflow-hidden rounded-2xl bg-paper-ink/5">
              {hits.map((p) => (
                <Pressable key={p} accessibilityRole="button" onPress={() => (set({ to: p }), setToFocus(false))} className="min-h-12 flex-row items-center gap-3 px-3 active:opacity-70">
                  <Avatar name={p} size={32} />
                  <Text className="font-sans-semibold text-base text-paper-ink">@{p}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <View className="flex-row items-baseline justify-center py-2">
            <Text className="font-sans-bold text-5xl text-paper-muted">{symbol}</Text>
            <TextInput
              accessibilityLabel="Amount"
              keyboardType="decimal-pad"
              placeholder="0"
              placeholderTextColor={PAPER_MUTED}
              value={d.amount}
              onChangeText={(v) => set({ amount: v.replace(/[^\d.]/g, '') })}
              className="min-w-10 font-sans-bold text-5xl text-paper-ink"
              style={{ fontVariant: ['tabular-nums'] }}
            />
          </View>
          <TextInput
            accessibilityLabel="Message (optional)"
            placeholder="Add a message"
            placeholderTextColor={PAPER_MUTED}
            multiline
            maxLength={MAX_MSG}
            value={d.msg}
            onChangeText={(msg) => set({ msg })}
            className="w-full text-center font-display text-paper-ink"
            style={{ fontSize: msgSize(d.msg.length) }}
          />
          {from ? <Text className="font-mono text-xs text-paper-muted">from @{from}</Text> : null}
        </Paper>
      </View>
      <View className="gap-2">
        <Text className="font-sans-medium text-sm text-muted">Opens</Text>
        <Choice options={WHEN} value={when} onChange={setWhen} />
        {when === 'pick' ? (
          <Field placeholder="YYYY-MM-DD, like 2027-01-31" keyboardType="numbers-and-punctuation" autoCorrect={false} value={picked} onChangeText={setPicked} hint={opens ? undefined : 'Pick a day after today.'} />
        ) : null}
        {opens > now ? <Text className="font-sans text-sm text-muted">They can open it {when === 'soon' ? 'in 2 minutes' : `on ${dateLabel(opens)} at ${atTime(opens)}`}.</Text> : null}
      </View>
    </Screen>
  )
}

/** Typed amount → what the note shows. */
const noteMoney = (amount: string) => formatMoney(Number(amount) > 0 ? fromLocal(amount) : 0n)

/** After the box flies off: who it reaches, a countdown to the day, and exactly what happens next. */
function OnItsWay({ mode, to, msg, opens, link, onDone }: { mode: GiftMode; to: string; msg: string; opens: number; link: string; onDone: () => void }) {
  const now = useNow()
  const [copied, setCopied] = useState(false)
  const text = `I wrapped a gift for you on Kin 🎁${msg.trim() ? ` "${msg.trim()}"` : ''} It opens on ${dateLabel(opens)}. Tap to open it:`
  const isLink = mode === 'link'
  return (
    <Screen
      footer={
        isLink ? (
          <>
            <Pressable
              onPress={() => Linking.openURL(`https://wa.me/?text=${encodeURIComponent(`${text} ${link}`)}`).catch(() => {})}
              accessibilityRole="button"
              className="h-14 flex-row items-center justify-center gap-2 rounded-full bg-good active:scale-[0.98]"
            >
              <Ico name="share" className="text-fun-ink" />
              <Text className="font-sans-semibold text-base text-fun-ink">Send on WhatsApp</Text>
            </Pressable>
            <Button kind="soft" onPress={() => Share.share({ message: `${text} ${link}` }).catch(() => {})}>Share another way</Button>
            <Button kind="ghost" onPress={() => (Clipboard.setStringAsync(link), setCopied(true))}>{copied ? 'Link copied ✓' : 'Copy link'}</Button>
            <Pressable onPress={onDone} accessibilityRole="button" className="h-12 items-center justify-center">
              <Text className="font-sans-semibold text-base text-muted">Done</Text>
            </Pressable>
          </>
        ) : (
          <Button onPress={onDone}>Done</Button>
        )
      }
    >
      <View className="items-center gap-5 pt-16">
        <Rise>
          <View className="size-20 items-center justify-center rounded-full bg-brand-soft">
            <Ico name="gift" size={36} className="text-brand" />
          </View>
        </Rise>
        <Rise delay={120}>
          <Text className="text-center font-display text-4xl text-ink">{isLink ? 'Your gift link is ready' : `The gift is on its way to @${to}`}</Text>
        </Rise>
        <Rise delay={220}>
          <View className="items-center gap-2">
            <Text className="font-sans text-sm text-muted">Opens in</Text>
            <Countdown seconds={opens - now} />
          </View>
        </Rise>
        <Rise delay={320}>
          <Text className="text-center font-sans text-base text-muted">
            {isLink
              ? `Whoever opens the link first, from ${dateLabel(opens)} at ${atTime(opens)}, keeps it.`
              : `@${to} can open it from ${dateLabel(opens)} at ${atTime(opens)}. They'll tap Open gift in Kin.`}
          </Text>
        </Rise>
        <Rise delay={400}>
          <Text className="rounded-[28px] bg-surface-2 px-5 py-3 text-center font-sans text-sm text-ink">
            {isLink ? `If nobody opens it by ${dateLabel(opens + BACK_DAYS * 86_400)}, you can take the money back in Gifts.` : `It's @${to}'s now, so it can't come back to you.`}
          </Text>
        </Rise>
      </View>
    </Screen>
  )
}
