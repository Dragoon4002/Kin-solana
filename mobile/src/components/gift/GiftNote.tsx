import type { ReactNode } from 'react'
import { Animated, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { Circle, Path, Svg } from 'react-native-svg'
import { Ico } from '../Ico'

// Gift parts shared by the send (GiftWrap) and the arrival (GiftReveal): the paper note, the box, the bow and the
// confetti (web components/gift/GiftNote.tsx). Plain version: the note doesn't fold, it shrinks into the box.

type AnimStyle = Animated.WithAnimatedValue<StyleProp<ViewStyle>>

export const NOTE_W = 280
export const BOX_W = 210
export const BOX_H = 120
export const MAX_MSG = 120
const BOX = '#ec5a7c' // fun-4
const BOX_DARK = '#c8455f'
const RIBBON = '#f2b830' // fun-2

/** Message shrinks as it grows so 120 chars still fit: 20 → 14 px. */
export const msgSize = (n: number) => Math.max(14, Math.min(20, 22 - n * 0.07))

/** Off-white paper card (receipt paper). */
export function Paper({ children }: { children: ReactNode }) {
  return (
    <View className="items-center gap-3 rounded-md bg-paper px-6 py-6" style={{ width: NOTE_W, elevation: 6, shadowColor: '#000', shadowOpacity: 0.22, shadowRadius: 10, shadowOffset: { width: 0, height: 6 } }}>
      {children}
    </View>
  )
}

export const GiftPill = () => (
  <View className="size-9 items-center justify-center rounded-lg bg-paper-ink/10">
    <Ico name="gift" size={18} className="text-paper-ink" />
  </View>
)

/** The read-only note: who it's for, the amount, the message, who it's from. */
export function NoteFace({ to, amount, msg, from }: { to: string; amount: string; msg: string; from: string }) {
  return (
    <Paper>
      <GiftPill />
      <Text className="font-mono text-[11px] font-bold tracking-[0.18em] text-paper-muted">A GIFT FOR</Text>
      <Text className="font-sans-bold text-xl text-paper-ink">{to}</Text>
      <Text className="py-3 font-sans-bold text-5xl text-paper-ink" style={{ fontVariant: ['tabular-nums'] }}>{amount}</Text>
      {msg ? <Text className="text-center font-display text-paper-ink" style={{ fontSize: msgSize(msg.length), lineHeight: msgSize(msg.length) * 1.3 }}>“{msg}”</Text> : null}
      {from ? <Text className="font-mono text-xs text-paper-muted">from @{from}</Text> : null}
    </Paper>
  )
}

export const Bow = ({ size = 84 }: { size?: number }) => (
  <Svg viewBox="0 0 80 44" width={size} height={(size * 44) / 80} fill={RIBBON} stroke={RIBBON}>
    <Path d="M40 30 C26 4 4 6 8 24 C10 34 26 34 40 30 Z" />
    <Path d="M40 30 C54 4 76 6 72 24 C70 34 54 34 40 30 Z" />
    <Path d="M37 30 L28 44 M43 30 L52 44" strokeWidth={5} strokeLinecap="round" fill="none" />
    <Circle cx={40} cy={29} r={6} />
  </Svg>
)

const Ribbon = () => <View pointerEvents="none" className="absolute inset-y-0" style={{ left: '50%', width: 26, marginLeft: -13, backgroundColor: RIBBON }} />

/** Box front (covers whatever sits inside it). Position it yourself. */
export const BoxFront = () => (
  <View pointerEvents="none" style={{ width: BOX_W, height: BOX_H, backgroundColor: BOX, borderTopLeftRadius: 4, borderTopRightRadius: 4, borderBottomLeftRadius: 14, borderBottomRightRadius: 14, overflow: 'hidden', elevation: 4 }}>
    <View style={{ height: 10, backgroundColor: BOX_DARK }} />
    <Ribbon />
  </View>
)

/** Box lid with ribbon and bow; `style` animates it on and off. */
export function Lid({ style }: { style?: AnimStyle }) {
  return (
    <Animated.View pointerEvents="none" style={[{ width: BOX_W + 22, height: 40, alignItems: 'center' }, style]}>
      <View style={{ position: 'absolute', bottom: 34 }}>
        <Bow />
      </View>
      <View style={{ width: '100%', height: 40, borderRadius: 8, backgroundColor: BOX, overflow: 'hidden', elevation: 5 }}>
        <Ribbon />
      </View>
    </Animated.View>
  )
}

/** Soft floor shadow under the box. */
export const Floor = ({ style }: { style?: AnimStyle }) => (
  <Animated.View pointerEvents="none" style={[{ width: BOX_W + 20, height: 14, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.18)' }, style]} />
)

// Burst from the box top: 26 bits on the upper half-circle (same spread as web BITS, no Math.random).
const COLORS = ['#f2b830', '#ec5a7c', '#3b8cf0', '#6c4ee0', '#22b573']
const BITS = Array.from({ length: 26 }, (_, i) => {
  const a = Math.PI + (i / 25) * Math.PI
  const d = 110 + ((i * 53) % 90)
  return { dx: Math.round(Math.cos(a) * d), dy: Math.round(Math.sin(a) * d), r: (i * 71) % 360, color: COLORS[i % COLORS.length], round: i % 2 === 1 }
})

/** Confetti driven by one 0→1 value: out to the spread by 0.7, then falls and fades. */
export function Confetti({ t }: { t: Animated.Value }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: '50%', width: 0, height: 0 }}>
      {BITS.map((b, i) => (
        <Animated.View
          key={i}
          style={{
            position: 'absolute',
            width: b.round ? 7 : 6,
            height: b.round ? 7 : 14,
            borderRadius: b.round ? 99 : 2,
            backgroundColor: b.color,
            opacity: t.interpolate({ inputRange: [0, 0.08, 0.65, 1], outputRange: [0, 1, 1, 0] }),
            transform: [
              { translateX: t.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0, b.dx, b.dx] }) },
              { translateY: t.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0, b.dy, b.dy + 70] }) },
              { rotate: t.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${b.r + 200}deg`] }) },
            ],
          }}
        />
      ))}
    </View>
  )
}
