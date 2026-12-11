import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import * as Linking from 'expo-linking'
import { useEffect, useRef, useState } from 'react'
import { Pressable, Text, TextInput, View } from 'react-native'
import { Rect, Svg } from 'react-native-svg'
import type { Address } from '../../lib/chain/chain'
import { formatMoney, getCurrency } from '../../lib/chain/money'
import { shortAddr } from '../../lib/chain/names'
import { CATEGORIES, type Category } from '../../lib/ui/categories'
import { Ico } from '../Ico'
import { MyKinko } from '../kinko/PersonKinko'
import { Big, Cols, Dash, Label, Slip, Ticks } from './Slip'

// The receipt as a paper ticket feeding out of the printer slot (web components/receipt/ReceiptTicket.tsx).
// Renders the ticket + the quiet proof line; the page owns <Screen back title="Receipt">.
// Skipped vs web: pull-to-tear, picture share card (onShare gets the text).

/** `explorer` = this payment's public page. */
export type Receipt = { explorer: string; amount: bigint; from: string; to: string; fromA?: Address; toA?: Address; out: boolean; at: Date; ok: boolean }

const INK = '#24201b'
const MUTED = '#756c61'
const COPIED_MS = 1500
const NOTE_MAX = 200
const NOTE_WARN_AT = 160

/** Friendly short receipt number: "A1B2C3…9F0E". */
const paymentId = (h: string) => `${h.slice(0, 6)}…${h.slice(-4)}`.toUpperCase()
const moneyAt = (n: number) => formatMoney(BigInt(Math.trunc(n)))

function useCopied(): [boolean, (text: string) => void] {
  const [done, setDone] = useState(false)
  return [
    done,
    (text) => {
      void Clipboard.setStringAsync(text)
      void Haptics.selectionAsync()
      setDone(true)
      setTimeout(() => setDone(false), COPIED_MS)
    },
  ]
}

/** Bars from the receipt number: same receipt, same barcode. Decoration only. */
function Barcode({ hash }: { hash: string }) {
  let x = 0
  const bars = [...hash.slice(2)].map((ch, i) => {
    const c = parseInt(ch, 36) % 16
    const w = 1 + ((c + i * 7) % 3)
    const bar = { x, w }
    x += w + 1 + ((c * 3 + i) % 2)
    return bar
  })
  return (
    <Svg viewBox={`0 0 ${x} 10`} preserveAspectRatio="none" width="100%" height={48}>
      {bars.map((b, i) => <Rect key={i} x={b.x} width={b.w} height={10} fill={INK} />)}
    </Svg>
  )
}

/** Who: @name, or the short account for someone not on Kin. Tap to copy. */
function Who({ label, who, a }: { label: string; who: string; a?: Address }) {
  const [done, copy] = useCopied()
  const acct = !!a && who === shortAddr(a)
  return (
    <View className="min-w-0 flex-1 items-center gap-1 px-2">
      <Label>{label}</Label>
      <Pressable onPress={() => copy(acct ? a! : who)} accessibilityRole="button" accessibilityLabel={acct ? 'Copy account for someone not on Kin' : `Copy name ${who}`} className="min-h-11 items-center rounded-xl px-2 active:scale-95">
        <Text numberOfLines={1} className={acct ? 'font-mono text-sm font-bold leading-7 text-paper-ink' : 'font-sans-bold text-lg text-paper-ink'}>{who}</Text>
        <Text className="font-mono text-[11px] text-paper-muted">{done ? 'Copied ✓' : acct ? 'Not on Kin · tap to copy' : 'Tap to copy'}</Text>
      </Pressable>
    </View>
  )
}

function Pill({ label, icon, onPress, a11y }: { label: string; icon: 'copy' | 'check' | 'share' | 'send'; onPress: () => void; a11y: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y} className="h-11 flex-1 flex-row items-center justify-center gap-1 rounded-full bg-paper-ink/10 px-2 active:scale-95">
      <Text className="font-mono text-xs text-paper-ink">{label}</Text>
      <Ico name={icon} size={14} color={INK} />
    </Pressable>
  )
}

export function ReceiptTicket({ hash, r, ms = 0, note = '', onNote, cat, onCategory, onShare }: {
  hash: string; r: Receipt; ms?: number
  /** Saved note (this phone only). `onNote` runs on blur and when the screen is left. */ note?: string; onNote?: (note: string) => void
  /** Sent payments: category, editable on the paper. */ cat?: Category | null; onCategory?: (c: Category) => void
  onShare?: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(note)
  const [idCopied, copyId] = useCopied()
  const latest = useRef({ text, onNote })
  useEffect(() => {
    latest.current = { text, onNote }
  })
  useEffect(() => () => latest.current.onNote?.(latest.current.text.trim()), [])

  const secs = ms > 0 ? (ms / 1000).toFixed(1) : null
  const day = r.at.toLocaleDateString(undefined, { dateStyle: 'medium' })
  const time = r.at.toLocaleTimeString(undefined, { timeStyle: 'short' })

  return (
    <View className="gap-4">
      <View className="px-4">
        <Slip label="Payment receipt">
          <View>
            <MyKinko mood="celebrate" size={56} />
            <View className="absolute -bottom-1 -right-3 size-8 items-center justify-center rounded-full border-2 border-paper bg-paper-good">
              <Ico name="check" size={16} color="#ffffff" />
            </View>
          </View>
          <Text className="font-mono text-base font-bold tracking-[0.25em] text-paper-ink">{r.out ? 'PAYMENT RECEIPT' : 'MONEY RECEIVED'}</Text>

          <Dash />
          <Big value={Number(r.amount)} format={moneyAt} label={r.out ? 'AMOUNT PAID' : 'AMOUNT RECEIVED'} unit={getCurrency()} />
          <View className="flex-row items-center gap-1.5 rounded-full bg-paper-good/15 px-3 py-1.5">
            <Text className="font-sans-semibold text-sm text-paper-good">{!r.ok ? 'Did not go through' : secs ? `Delivered in ${secs}s` : 'Delivered'}</Text>
            {r.ok ? <Ticks /> : null}
          </View>

          <Dash />
          <View className="w-full items-center gap-2">
            <Label>FOR</Label>
            {r.out && cat ? (
              <Pressable onPress={() => setEditing((e) => !e)} accessibilityState={{ expanded: editing }} className="h-11 flex-row items-center gap-1.5 rounded-full bg-paper-ink/10 px-4 active:scale-95">
                <Ico name={cat.icon} size={16} color={INK} />
                <Text className="font-sans-semibold text-sm text-paper-ink">{cat.label}</Text>
                <Text className="font-sans text-xs text-paper-muted">{editing ? 'Done' : 'Change'}</Text>
              </Pressable>
            ) : null}
            {r.out && cat && editing ? (
              <View className="flex-row flex-wrap justify-center gap-1.5 px-1 py-1" accessibilityRole="radiogroup" accessibilityLabel="Category">
                {CATEGORIES.map((c) => {
                  const on = cat.id === c.id
                  return (
                    <Pressable key={c.id} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => (onCategory?.(c), setTimeout(() => setEditing(false), 220))}
                      className={`h-9 flex-row items-center gap-1 rounded-full px-3 ${on ? 'bg-paper-ink' : 'bg-paper-ink/10'}`}>
                      <Ico name={c.icon} size={14} color={on ? '#f5f0e6' : INK} />
                      <Text className={`font-sans-semibold text-xs ${on ? 'text-paper' : 'text-paper-ink'}`}>{c.label}</Text>
                    </Pressable>
                  )
                })}
              </View>
            ) : null}
            <TextInput
              value={text}
              onChangeText={(t) => setText(t.replace(/\n/g, ' '))}
              onBlur={() => onNote?.(text.trim())}
              maxLength={NOTE_MAX}
              multiline
              submitBehavior="blurAndSubmit"
              accessibilityLabel="Note"
              placeholder="Add a note"
              placeholderTextColor={MUTED}
              className="min-h-11 w-full max-w-72 border-b border-dashed border-paper-line px-2 py-2.5 text-center font-mono text-sm text-paper-ink"
            />
            {text.length > NOTE_WARN_AT ? <Text className="font-mono text-[11px] text-paper-muted">{NOTE_MAX - text.length} left</Text> : null}
          </View>

          <Dash />
          <Cols>
            <Who label="TO" who={r.to} a={r.toA} />
            <Who label="FROM" who={r.from} a={r.fromA} />
          </Cols>

          <Dash />
          <View className="w-full gap-4">
            <View className="flex-row">
              {secs ? (
                <View className="flex-1 gap-1">
                  <Label>SPEED</Label>
                  <Text className="font-mono text-sm font-bold text-paper-ink">{secs}s</Text>
                </View>
              ) : null}
              <View className="flex-1 gap-1">
                <Label>FEE</Label>
                <Text className="font-mono text-sm font-bold text-paper-ink">{formatMoney(0n)}</Text>
              </View>
            </View>
            <View className="gap-1">
              <Label>DATE &amp; TIME</Label>
              <Text className="font-mono text-sm font-bold text-paper-ink">{day} · {time}</Text>
            </View>
          </View>

          <Dash />
          <View className="w-full items-center gap-1">
            <Label>PAYMENT ID</Label>
            <Text className="font-mono text-sm font-bold tracking-wider text-paper-ink">{paymentId(hash)}</Text>
            <Barcode hash={hash} />
            <View className="mt-2 w-full flex-row gap-1.5">
              <Pill label={idCopied ? 'Copied' : 'Copy ID'} icon={idCopied ? 'check' : 'copy'} onPress={() => copyId(hash)} a11y="Copy full payment ID" />
              <Pill label="Verify" icon="send" onPress={() => void Linking.openURL(r.explorer)} a11y="Verify this payment publicly" />
              {onShare ? <Pill label="Share" icon="share" onPress={onShare} a11y="Share receipt" /> : null}
            </View>
          </View>
        </Slip>
      </View>
      <Text className="px-6 font-sans text-xs text-muted">Every Kin payment is recorded publicly, so anyone can check it happened. Settled in dollars, no fees.</Text>
    </View>
  )
}
