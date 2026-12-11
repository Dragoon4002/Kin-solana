import { useEffect, useState, type ReactNode } from 'react'
import { ActivityIndicator, Animated, Easing, Text, View } from 'react-native'
import { Circle, Defs, Line, LinearGradient, Path, Rect, Stop, Svg } from 'react-native-svg'
import { useCSSVariable, useUniwind } from 'uniwind'

// The printed-ticket model for every money moment (web components/receipt/Slip.tsx + kt-* in globals.css): a metal
// slot, and off-white paper that feeds out of it with a scalloped tear at the bottom. Paper colours = paper-* tokens.
// ponytail: no pull-to-tear gesture (web useTearOff); pages put a Done button under the slip instead.

export const AMOUNT_COUNT_DELAY_MS = 780
export const AMOUNT_COUNT_MS = 420
const FEED_MS = 1250
const PAPER = '#f5f0e6'
const PAPER_LINE = '#b9ae9f'

/** The metal printer slot with its dark mouth. Metal follows the theme. */
export function Slot() {
  const dark = useUniwind().theme === 'dark'
  const stops = dark ? ['#8d9097', '#4b4d53', '#36383d', '#64676e'] : ['#f2f2f4', '#b9bbc1', '#9a9ca3', '#d6d7db']
  return (
    <View style={{ height: 30, zIndex: 2, elevation: 6, borderRadius: 999, shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 9, shadowOffset: { width: 0, height: 8 } }}>
      <Svg width="100%" height={30}>
        <Defs>
          <LinearGradient id="kt-metal" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={stops[0]} />
            <Stop offset="0.45" stopColor={stops[1]} />
            <Stop offset="0.55" stopColor={stops[2]} />
            <Stop offset="1" stopColor={stops[3]} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height={30} rx={15} fill="url(#kt-metal)" />
      </Svg>
      <View style={{ position: 'absolute', left: 14, right: 14, top: 11, bottom: 9, borderRadius: 999, overflow: 'hidden' }}>
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id="kt-mouth" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#000000" />
              <Stop offset="0.7" stopColor="#1a1917" />
              <Stop offset="1" stopColor="#2b2925" />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#kt-mouth)" />
        </Svg>
      </View>
    </View>
  )
}

/** Scalloped tear: 18px bites cut out of the paper bottom (drawn in the page colour). */
function Scallops() {
  const bg = String(useCSSVariable('--color-bg'))
  const [w, setW] = useState(0)
  const n = Math.ceil(w / 18)
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: 14, backgroundColor: PAPER }}>
      <Svg width="100%" height={14}>
        {Array.from({ length: n }, (_, i) => (
          <Circle key={i} cx={i * 18 + 9} cy={14} r={7} fill={bg} />
        ))}
      </Svg>
    </View>
  )
}

/** A slip printing out of the slot: the paper slides down from under the mouth. */
export function Slip({ label, children }: { label: string; children: ReactNode }) {
  const [h, setH] = useState(0)
  const [feed] = useState(() => new Animated.Value(0))
  useEffect(() => {
    if (!h) return
    Animated.timing(feed, { toValue: 1, duration: FEED_MS, delay: 120, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start()
  }, [h, feed])
  const translateY = feed.interpolate({ inputRange: [0, 1], outputRange: [-(h || 2000), 0] })
  return (
    <View>
      <Slot />
      <View style={{ marginTop: -10, paddingHorizontal: 14, overflow: 'hidden' }}>
        <Animated.View accessibilityLabel={label} onLayout={(e) => setH(e.nativeEvent.layout.height)} style={{ opacity: h ? 1 : 0, transform: [{ translateY }] }}>
          <View className="items-center gap-4 bg-paper px-5 pb-6 pt-9">{children}</View>
          <Scallops />
        </Animated.View>
        {/* curl: the paper bends into the slot, so its top is in shade */}
        <Svg pointerEvents="none" width="100%" height={34} style={{ position: 'absolute', top: 0, left: 14, right: 14 }}>
          <Defs>
            <LinearGradient id="kt-curl" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#000" stopOpacity={0.42} />
              <Stop offset="0.4" stopColor="#000" stopOpacity={0.12} />
              <Stop offset="1" stopColor="#000" stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height={34} fill="url(#kt-curl)" />
        </Svg>
      </View>
    </View>
  )
}

/** Empty slot with a spinner and what's happening: the slip prints once it's done. */
export function SlotWait({ title, text, children }: { title?: string; text: string; children?: ReactNode }) {
  const muted = String(useCSSVariable('--color-muted'))
  return (
    <View accessibilityState={{ busy: true }}>
      <Slot />
      <View className="items-center gap-3 px-4 pt-10">
        <ActivityIndicator color={muted} size="large" />
        {title ? <Text className="font-display text-5xl text-ink">{title}</Text> : null}
        <Text className="text-center font-mono text-sm text-muted" accessibilityRole="text">{text}</Text>
        {children}
      </View>
    </View>
  )
}

/** Empty slot with a message: link incomplete, couldn't load, not valid. */
export function SlotNote({ title, children, bad }: { title: string; children: ReactNode; bad?: boolean }) {
  return (
    <View>
      <Slot />
      <View className="items-center gap-3 px-4 pt-10">
        {bad ? (
          <View className="size-14 items-center justify-center rounded-full bg-bad-soft">
            <Text className="font-sans-bold text-2xl text-bad">!</Text>
          </View>
        ) : null}
        <Text className="font-mono text-sm font-bold tracking-[0.2em] text-ink">{title}</Text>
        {typeof children === 'string' ? <Text className="text-center font-sans text-sm text-muted">{children}</Text> : children}
      </View>
    </View>
  )
}

/** Dashed rule across the paper. */
export const Dash = () => (
  <Svg width="100%" height={2} style={{ opacity: 0.8 }}>
    <Line x1="0" y1="1" x2="100%" y2="1" stroke={PAPER_LINE} strokeWidth={2} strokeDasharray="6 4" />
  </Svg>
)

/** Paper label ("AMOUNT PAID"). */
export const Label = ({ children }: { children: ReactNode }) => <Text className="font-mono text-[11px] font-bold tracking-[0.18em] text-paper-muted">{children}</Text>

/** Counts `value` up from 0 (ease-out cubic) after `delay`. */
export function CountUp({ value, format, ms = 520, delay = 80 }: { value: number; format: (n: number) => string; ms?: number; delay?: number }) {
  const [p, setP] = useState(0)
  useEffect(() => {
    let raf = 0
    const t0 = Date.now() + delay
    const tick = () => {
      const x = Math.min(1, Math.max(0, (Date.now() - t0) / ms))
      setP(1 - (1 - x) ** 3)
      if (x < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [ms, delay])
  return <>{p >= 1 ? format(value) : format(value * p)}</>
}

/** Big amount that counts up as it leaves the slot. */
export function Big({ value, format, label, unit, delay = AMOUNT_COUNT_DELAY_MS }: { value: number; format: (n: number) => string; label?: string; unit?: string; delay?: number }) {
  return (
    <View className="items-center gap-2">
      {label ? <Label>{label}</Label> : null}
      <View className="flex-row items-baseline gap-1.5">
        <Text className="font-sans-bold text-5xl tracking-tight text-paper-ink" style={{ fontVariant: ['tabular-nums'] }}>
          <CountUp value={value} format={format} delay={delay} ms={AMOUNT_COUNT_MS} />
        </Text>
        {unit ? <Text className="font-mono text-sm font-bold text-paper-muted">{unit}</Text> : null}
      </View>
    </View>
  )
}

/** Label over a value, centered (TO / OPENS / EXPIRES). */
export function Field({ k, v, sub }: { k: string; v: ReactNode; sub?: ReactNode }) {
  return (
    <View className="min-w-0 flex-1 items-center gap-1 px-2">
      <Label>{k}</Label>
      <Text numberOfLines={1} className="font-mono text-sm font-bold text-paper-ink">{v}</Text>
      {sub ? <Text className="font-mono text-[11px] text-paper-muted">{sub}</Text> : null}
    </View>
  )
}

/** Two fields side by side with a dashed divider between (like TO | FROM). */
export function Cols({ children }: { children: [ReactNode, ReactNode] }) {
  return (
    <View className="w-full flex-row">
      {children[0]}
      <View className="self-stretch" style={{ width: 2 }}>
        <Svg width={2} height="100%">
          <Line x1="1" y1="0" x2="1" y2="100%" stroke={PAPER_LINE} strokeWidth={2} strokeDasharray="6 4" />
        </Svg>
      </View>
      {children[1]}
    </View>
  )
}

const STAMP = { ink: '#24201b', good: '#1f9d6b', bad: '#b3412e', warn: '#9a6a00' }
/** Rubber stamp over the paper (status): lands with a thump after the print. */
export function Stamp({ children, tone = 'ink' }: { children: ReactNode; tone?: keyof typeof STAMP }) {
  const [v] = useState(() => new Animated.Value(0))
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 380, delay: FEED_MS + 200, easing: Easing.out(Easing.back(2)), useNativeDriver: true }).start()
  }, [v])
  const c = STAMP[tone]
  return (
    <Animated.View
      style={{ opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0, 0.85] }), transform: [{ rotate: '-6deg' }, { scale: v.interpolate({ inputRange: [0, 1], outputRange: [1.8, 1] }) }], borderColor: c, borderWidth: 3, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 4 }}
    >
      <Text className="font-mono text-sm font-bold tracking-[0.2em]" style={{ color: c }}>{children}</Text>
    </Animated.View>
  )
}

/** Mono countdown in four boxes (DAYS : HRS : MIN : SEC). */
export function TicketCountdown({ seconds }: { seconds: number }) {
  const s = Math.max(0, Math.floor(seconds))
  const parts = [[Math.floor(s / 86400), 'DAYS'], [Math.floor((s % 86400) / 3600), 'HRS'], [Math.floor((s % 3600) / 60), 'MIN'], [s % 60, 'SEC']] as const
  return (
    <View className="flex-row items-start gap-1" accessibilityRole="timer" accessibilityLabel={`${parts.map(([n, l]) => `${n} ${l.toLowerCase()}`).join(' ')} left`}>
      {parts.map(([n, l], i) => (
        <View key={l} className="flex-row items-start gap-1">
          {i > 0 ? <Text className="pt-1.5 font-mono text-xl text-paper-muted">:</Text> : null}
          <View className="items-center">
            <Text className="min-w-11 rounded-lg bg-paper-ink/10 px-1.5 py-1 text-center font-mono text-2xl font-bold text-paper-ink">{String(n).padStart(2, '0')}</Text>
            <Text className="mt-1 font-mono text-[9px] font-bold tracking-[0.18em] text-paper-muted">{l}</Text>
          </View>
        </View>
      ))}
    </View>
  )
}

/** Small ✓ for "Delivered ✓" pills. */
export const Ticks = ({ color = '#1f9d6b' }: { color?: string }) => (
  <Svg viewBox="0 0 20 12" width={20} height={12} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    <Path d="M3 6.5 7 10.5l8-8.5" />
  </Svg>
)
