import * as Haptics from 'expo-haptics'
import { router, type Href } from 'expo-router'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ActivityIndicator, Animated, Modal, Pressable, ScrollView, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Circle, Path, Rect, Svg } from 'react-native-svg'
import { ScopedVariables, useCSSVariable, useResolveClassNames } from 'uniwind'
import { formatMoney, getCurrency } from '../lib/chain/money'
import type { Verdict } from '../lib/market'
import { usePrivate } from '../lib/ui/privacy'
import { Ico, type IconName } from './Ico'
import { Kinko } from './kinko/Kinko'
import { useAvatarLook } from './kinko/PersonKinko'

// Kin UI kit, port of web app/src/components/ui/index.tsx. Token classes only (src/global.css), 44px+ targets.
// Kept mobile-only extras (Title, Label, Body, Money, CoinGeckoNote, Empty, Screen `footer`/`scroll`) that screens use.

export { Ico, type IconName }

/** Plain string/number → styled <Text>; anything else rendered as is (RN text must sit inside <Text>). */
const txt = (n: ReactNode, cls: string, lines?: number) =>
  typeof n === 'string' || typeof n === 'number' ? (
    <Text numberOfLines={lines} className={cls}>
      {n}
    </Text>
  ) : (
    n
  )

/** Back to the previous screen; `href` when there is none (opened from a link/notification). */
export const goBack = (href: string) => (router.canGoBack() ? router.back() : router.replace(href as Href))

// Zen sheet: inside it, bg/surface/surface-2/line/ink/muted/brand* read the sheet-* tokens (web `.sheet` re-scope).
const SHEET_VARS = ['bg', 'surface', 'surface-2', 'line', 'ink', 'muted', 'brand', 'brand-ink', 'brand-soft'].map((n) => `--color-${n}`)
const SHEET_SRC = ['sheet', 'sheet-surface', 'sheet-card', 'sheet-line', 'sheet-ink', 'sheet-muted', 'sheet-brand', 'sheet-brand-ink', 'sheet-brand-soft'].map((n) => `--color-${n}`)

/** Light rounded panel on the dark page (web `.sheet`): bg-sheet, and token classes inside use the sheet palette.
 *  Give it the shape (`rounded-t-[36px] flex-1`…) via className. */
export function OnSheet({ children, className = '', style }: { children: ReactNode; className?: string; style?: ViewStyle }) {
  const key = useCSSVariable(SHEET_SRC).map(String).join(' ')
  const variables = useMemo(() => {
    const v = key.split(' ')
    return Object.fromEntries(SHEET_VARS.map((n, i) => [n, v[i]]))
  }, [key])
  return (
    <ScopedVariables variables={variables}>
      <View className={`bg-bg ${className}`} style={style}>
        {children}
      </View>
    </ScopedVariables>
  )
}

/**
 * Page with safe-area padding. Header (web): `title` (bold xl), `back` (‹ button → previous screen, else this href),
 * `action` (right side). Headed screens = header on the dark page + content on a light rounded <OnSheet> that runs to
 * the bottom edge (zen / Home look); headerless screens (pickers, success states, camera) stay full page.
 * `wide` = no side padding (full-bleed Rows/Bands). `footer` stays pinned below the scroll area (primary actions).
 * `scroll={false}` when the page brings its own list.
 * `credit`: "Rates: Data by CoinGecko" under the content. Default = on when the local currency isn't USD (live CoinGecko FX
 * converts every amount); `true` for screens showing CoinGecko market data, `false` where the screen shows its own line.
 */
export function Screen({ children, footer, scroll = true, title, back, action, wide, credit }: {
  children: ReactNode; footer?: ReactNode; scroll?: boolean; title?: ReactNode; back?: string; action?: ReactNode; wide?: boolean; credit?: boolean
}) {
  const insets = useSafeAreaInsets()
  const pad = wide ? '' : 'px-5'
  const headed = !!(title || back || action)
  const top = { paddingTop: Math.max(16, insets.top + 8) }
  const sheetTop = headed ? 28 : 0 // clears the sheet's 36px rounded corners
  const bottom = footer ? 0 : insets.bottom
  const content = scroll ? (
    <ScrollView className="flex-1" contentContainerClassName={`${pad} gap-4`} contentContainerStyle={[!headed && top, { paddingTop: headed ? sheetTop : undefined, paddingBottom: 32 + bottom }]} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  ) : (
    <View className={`flex-1 gap-4 ${pad}`} style={[!headed && top, { paddingTop: headed ? sheetTop : undefined, paddingBottom: bottom }]}>
      {children}
    </View>
  )
  const cg = (credit ?? getCurrency() !== 'USD') ? (
    <View className="items-center px-5 pt-1" style={{ paddingBottom: footer ? 0 : Math.max(16, insets.bottom + 12) }}>
      <CoinGeckoNote />
    </View>
  ) : null
  const foot = footer ? (
    <View className="gap-2 bg-bg px-5 pt-3" style={{ paddingBottom: Math.max(20, insets.bottom + 16) }}>
      {footer}
    </View>
  ) : null
  if (!headed)
    return (
      <View className="flex-1 bg-bg">
        {content}
        {cg}
        {foot}
      </View>
    )
  return (
    <View className="flex-1 bg-bg" style={top}>
      <View className="mb-4 min-h-11 flex-row items-center gap-3 px-5">
        {back ? (
          <Pressable onPress={() => goBack(back)} accessibilityRole="button" accessibilityLabel="Back" className="-ml-2 size-11 items-center justify-center rounded-full active:bg-surface-2">
            <View style={{ transform: [{ rotate: '180deg' }] }}>
              <Ico name="chevron" size={24} className="text-ink" />
            </View>
          </Pressable>
        ) : null}
        <View className="flex-1">{txt(title, 'font-sans-bold text-xl text-ink', 1)}</View>
        {action}
      </View>
      <OnSheet className="flex-1 overflow-hidden rounded-t-[36px]">
        {content}
        {cg}
        {foot}
      </OnSheet>
    </View>
  )
}

/** Big serif page title (hero). For the small bold header title use <Screen title>. */
export const Title = ({ children, sub }: { children: ReactNode; sub?: ReactNode }) => (
  <View className="gap-1">
    <Text className="font-display text-4xl text-ink">{children}</Text>
    {sub ? <Text className="font-sans text-base text-muted">{sub}</Text> : null}
  </View>
)

/** Small uppercase label above a group. */
export const Label = ({ children }: { children: ReactNode }) => <Text className="font-sans-semibold text-xs uppercase tracking-widest text-muted">{children}</Text>

export const Body = ({ children, muted }: { children: ReactNode; muted?: boolean }) => (
  <Text className={`font-sans text-base ${muted ? 'text-muted' : 'text-ink'}`}>{children}</Text>
)

/** Rounded surface card (web zen: rounded-[28px] p-5, no border; white on a sheet). */
export const Card = ({ children, onPress, className = '' }: { children: ReactNode; onPress?: () => void; className?: string }) => {
  const cls = `gap-2 rounded-[28px] bg-surface p-5 ${className}`
  return onPress ? (
    <Pressable onPress={onPress} className={`${cls} active:opacity-80`}>
      {children}
    </Pressable>
  ) : (
    <View className={cls}>{children}</View>
  )
}

type ButtonKind = 'primary' | 'soft' | 'ghost' | 'ink' | 'secondary' | 'danger'
const BTN: Record<ButtonKind, [string, string]> = {
  primary: ['bg-brand', 'text-brand-ink'],
  soft: ['bg-brand-soft', 'text-brand'],
  ghost: ['bg-surface border border-line', 'text-ink'],
  ink: ['bg-ink', 'text-bg'],
  secondary: ['bg-surface-2', 'text-ink'],
  danger: ['bg-bad', 'text-fun-ink'], // brand-ink flips per mode; white always reads on red
}
/** Full-width pill button (h-14). `title` or children. Kinds = web variants (primary/soft/ghost/ink) + secondary/danger. */
export function Button({ title, children, onPress, kind = 'primary', busy, disabled, className = '' }: {
  title?: string; children?: ReactNode; onPress: () => void; kind?: ButtonKind; busy?: boolean; disabled?: boolean; className?: string
}) {
  const [bg, fg] = BTN[kind]
  const off = disabled || busy
  const spin = useResolveClassNames(fg).color
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      disabled={off}
      onPress={onPress}
      className={`h-14 w-full flex-row items-center justify-center gap-2 rounded-full px-6 ${bg} ${off ? 'opacity-40' : 'active:scale-[0.98] active:opacity-90'} ${className}`}
    >
      {busy ? <ActivityIndicator color={typeof spin === 'string' ? spin : undefined} /> : txt(children ?? title, `font-sans-semibold text-base ${fg}`)}
    </Pressable>
  )
}

/** Full-bleed section heading (zen: plain muted label, no strip) ("DETAILS", "MORE"). Use inside <Screen wide>. */
export function Band({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <View className="flex-row items-center justify-between px-5 pb-1 pt-3">
      <Text className="font-sans-semibold text-sm text-muted">{children}</Text>
      {action}
    </View>
  )
}

/** Full-bleed list row: icon, title/subtitle, trailing. `href` navigates, `onPress` acts. */
export function Row({ icon, title, sub, trail, href, onPress }: { icon?: ReactNode; title: ReactNode; sub?: ReactNode; trail?: ReactNode; href?: string; onPress?: () => void }) {
  const body = (
    <>
      {icon}
      <View className="min-w-0 flex-1">
        {txt(title, 'font-sans-semibold text-base text-ink', 1)}
        {sub ? txt(sub, 'font-sans text-sm text-muted', 1) : null}
      </View>
      {typeof trail === 'string' ? <Text className="font-sans text-sm text-muted">{trail}</Text> : trail}
    </>
  )
  const cls = 'min-h-16 w-full flex-row items-center gap-3.5 px-5 py-3'
  const go = href ? () => router.push(href as Href) : onPress
  return go ? (
    <Pressable onPress={go} accessibilityRole="button" className={`${cls} active:bg-surface-2`}>
      {body}
    </Pressable>
  ) : (
    <View className={cls}>{body}</View>
  )
}

const PEEK_MS = 3000
const AMOUNT_SIZE = { md: 'text-4xl', lg: 'text-5xl', xl: 'text-6xl' }

/** Big serif money figure. Pass the formatted string ("₹4,425.50"); cents are dimmed.
 *  `secret` = "••••" in private mode; tap to peek for 3s. */
export function Amount({ value, size = 'xl', className = '', secret }: { value: string; size?: 'md' | 'lg' | 'xl'; className?: string; secret?: boolean }) {
  const hidden = usePrivate() && secret
  const [peek, setPeek] = useState(false)
  const m = value.match(/^(.*?)([.,]\d{2})(\D*)$/)
  const cls = `font-display ${AMOUNT_SIZE[size]} ${className}`
  if (hidden && !peek)
    return (
      <Text
        accessibilityRole="button"
        accessibilityLabel="Amount hidden. Tap to peek"
        onPress={() => (setPeek(true), setTimeout(() => setPeek(false), PEEK_MS))}
        className={`${cls} min-h-11 tracking-widest text-muted`}
      >
        ••••
      </Text>
    )
  return (
    <Text className={`${cls} tracking-tight text-ink`} style={{ fontVariant: ['tabular-nums'] }}>
      {m ? (
        <>
          {m[1]}
          <Text className="text-muted">{m[2]}</Text>
          {m[3]}
        </>
      ) : (
        value
      )}
    </Text>
  )
}

/** Money in the user's currency, 2 decimals, hidden in private mode. `units` = USDC base units. xl = serif <Amount>. */
export function Money({ units, size = 'md' }: { units: bigint; size?: 'sm' | 'md' | 'xl' }) {
  const hidden = usePrivate()
  if (size === 'xl') return <Amount value={formatMoney(units)} secret />
  const cls = size === 'md' ? 'font-sans-semibold text-lg' : 'font-sans text-sm'
  return <Text className={`${cls} text-ink`}>{hidden ? '••••' : formatMoney(units)}</Text>
}

/** Pill segmented control (horizontal scroll). */
export function Tabs<T extends string>({ value, options, onChange }: { value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
      {options.map(([v, label]) => (
        <Pressable key={v} onPress={() => onChange(v)} accessibilityRole="tab" accessibilityState={{ selected: v === value }} className={`h-10 justify-center rounded-full px-4 ${v === value ? 'bg-brand-soft' : 'bg-surface'}`}>
          <Text className={`font-sans-semibold text-sm ${v === value ? 'text-brand' : 'text-muted'}`}>{label}</Text>
        </Pressable>
      ))}
    </ScrollView>
  )
}

const CHIP = {
  muted: ['bg-surface-2', 'text-muted'],
  good: ['bg-good-soft', 'text-good'],
  brand: ['bg-brand-soft', 'text-brand'],
  warn: ['bg-warn-soft', 'text-warn'],
  bad: ['bg-bad-soft', 'text-bad'],
} as const
/** Small status pill. Optional leading icon. */
export function Chip({ children, tone = 'muted', icon }: { children: ReactNode; tone?: keyof typeof CHIP; icon?: IconName }) {
  const [bg, fg] = CHIP[tone]
  return (
    <View className={`flex-row items-center gap-1 self-start rounded-full px-2.5 py-1 ${bg}`}>
      {icon ? <Ico name={icon} size={12} className={fg} /> : null}
      {txt(children, `font-sans-semibold text-xs ${fg}`)}
    </View>
  )
}

/** Progress ring (0–1) with centered content. */
export function Ring({ value, size = 160, stroke = 14, children }: { value: number; size?: number; stroke?: number; children?: ReactNode }) {
  const [track, good] = useCSSVariable(['--color-surface-2', '--color-good'])
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const v = Math.max(0, Math.min(1, value))
  return (
    <View className="items-center justify-center" style={{ width: size, height: size }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={String(track)} strokeWidth={stroke} />
        <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={String(good)} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${c}`} strokeDashoffset={c * (1 - v)} />
      </Svg>
      <View className="items-center">{children}</View>
    </View>
  )
}

/** Big countdown "01 : 21 : 19 : 01". Caller re-renders each second (useNow). */
export function Countdown({ seconds }: { seconds: number }) {
  const s = Math.max(0, Math.floor(seconds))
  const parts = [
    [Math.floor(s / 86400), 'Days'],
    [Math.floor((s % 86400) / 3600), 'Hours'],
    [Math.floor((s % 3600) / 60), 'Minutes'],
    [s % 60, 'Seconds'],
  ] as const
  return (
    <View className="flex-row items-start gap-1">
      {parts.map(([n, label], i) => (
        <View key={label} className="flex-row items-start gap-1">
          {i > 0 ? <Text className="font-display text-4xl text-muted">:</Text> : null}
          <View className="items-center">
            <Text className="font-display text-5xl text-ink" style={{ fontVariant: ['tabular-nums'] }}>{String(n).padStart(2, '0')}</Text>
            <Text className="mt-1 font-sans text-[10px] text-muted">{label}</Text>
          </View>
        </View>
      ))}
    </View>
  )
}

/** Web's text input look (for custom inputs). */
export const inputClass = 'h-14 w-full rounded-2xl border border-transparent bg-surface px-4 font-sans text-base text-ink'

/** Labelled text input (web Field + inputClass). Brand border while focused. */
export function Field({ label, hint, onFocus, onBlur, className = '', ...props }: TextInputProps & { label?: string; hint?: string }) {
  const [focus, setFocus] = useState(false)
  const muted = useCSSVariable('--color-muted')
  return (
    <View className="gap-1.5">
      {label ? <Text className="font-sans-medium text-sm text-muted">{label}</Text> : null}
      <TextInput
        placeholderTextColor={String(muted)}
        onFocus={(e) => (setFocus(true), onFocus?.(e))}
        onBlur={(e) => (setFocus(false), onBlur?.(e))}
        {...props}
        className={`${inputClass} ${focus ? 'border-brand' : ''} ${className}`}
      />
      {hint ? <Text className="font-sans text-xs text-muted">{hint}</Text> : null}
    </View>
  )
}

const FUN = ['bg-fun-1', 'bg-fun-2', 'bg-fun-3', 'bg-fun-4', 'bg-fun-5']
/** Stable fun background class for a name (Moments cards etc.). */
export const funBg = (name = '') => FUN[[...name].reduce((h, c) => h + c.charCodeAt(0), 0) % FUN.length]

/** Person's picture = their Kinko (published look, or a stable default from their name).
 *  `plain` = an account outside Kin (pasted/scanned): generic person silhouette. */
export function Avatar({ name, size = 44, plain = false }: { name?: string; size?: number; plain?: boolean }) {
  const handle = name?.replace(/^@/, '')
  const look = useAvatarLook(handle)
  const muted = useCSSVariable('--color-muted')
  return (
    <View className="shrink-0 items-center justify-end overflow-hidden rounded-full bg-surface-2" style={{ width: size, height: size }} accessibilityLabel={handle ? `@${handle}` : undefined}>
      {plain ? (
        <Svg viewBox="0 0 24 24" width={size} height={size}>
          <Circle cx="12" cy="9" r="4" fill={String(muted)} />
          <Path d="M4 22c0-4.4 3.6-7 8-7s8 2.6 8 7" fill={String(muted)} />
        </Svg>
      ) : (
        <Kinko look={look} size={size} avatar />
      )}
    </View>
  )
}

/** Error message box; shakes + error haptic on each new message. */
export function ErrorText({ children }: { children?: string | null }) {
  const [x] = useState(() => new Animated.Value(0))
  useEffect(() => {
    if (!children) return
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
    x.setValue(0)
    Animated.timing(x, { toValue: 1, duration: 350, useNativeDriver: true }).start()
  }, [children, x])
  if (!children) return null
  const translateX = x.interpolate({ inputRange: [0, 0.2, 0.4, 0.6, 0.8, 1], outputRange: [0, -5, 5, -5, 5, 0] })
  return (
    <Animated.View accessibilityRole="alert" className="rounded-2xl bg-bad-soft px-4 py-3" style={{ transform: [{ translateX }] }}>
      <Text className="font-sans text-sm text-bad">{children}</Text>
    </Animated.View>
  )
}

/** Fade + rise in after `delay` ms (web .kin-rise). */
export function Rise({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  const [v] = useState(() => new Animated.Value(0))
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 400, delay, useNativeDriver: true }).start()
  }, [v, delay])
  return <Animated.View style={{ opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }}>{children}</Animated.View>
}

/** Success state after a payment settles: green check pops with a pulse ring, title + subtitle rise in. Success haptic. */
export function Delivered({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  const [pop] = useState(() => new Animated.Value(0))
  const [ring] = useState(() => new Animated.Value(0))
  const tick = String(useCSSVariable('--color-fun-ink'))
  useEffect(() => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    Animated.spring(pop, { toValue: 1, friction: 5, tension: 120, useNativeDriver: true }).start()
    Animated.timing(ring, { toValue: 1, duration: 900, delay: 200, useNativeDriver: true }).start()
  }, [pop, ring])
  return (
    <View className="flex-1 items-center justify-center gap-3">
      <View className="size-20 items-center justify-center">
        <Animated.View
          className="absolute size-20 rounded-full bg-good"
          style={{ opacity: ring.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }), transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [1, 1.9] }) }] }}
        />
        <Animated.View className="size-20 items-center justify-center rounded-full bg-good" style={{ opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }] }}>
          <Svg viewBox="0 0 24 24" width={36} height={36} fill="none" stroke={tick} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M5 12.5 9.5 17 19 7.5" />
          </Svg>
        </Animated.View>
      </View>
      <Rise delay={120}>
        <Text className="text-center font-display text-4xl text-ink">{title}</Text>
      </Rise>
      {subtitle ? (
        <Rise delay={200}>
          <Text className="text-center font-sans text-base text-muted">{subtitle}</Text>
        </Rise>
      ) : null}
      <View className="mt-6 w-full">
        <Rise delay={280}>{children}</Rise>
      </View>
    </View>
  )
}

/** The ONE icon container for cards, rows and tiles. "brand" only for the single primary item on a screen. */
export function IconTile({ name, size = 48, tone = 'neutral' }: { name: IconName; size?: number; tone?: 'neutral' | 'brand' }) {
  return (
    <View className={`shrink-0 items-center justify-center rounded-2xl ${tone === 'brand' ? 'bg-brand-soft' : 'bg-surface-2'}`} style={{ width: size, height: size }}>
      <Ico name={name} size={Math.round(size * 0.46)} className={tone === 'brand' ? 'text-brand' : 'text-ink'} />
    </View>
  )
}

/** Kin logo mark. Colour defaults to ink. */
export function KinMark({ size = 28, color }: { size?: number; color?: string }) {
  const ink = useCSSVariable('--color-ink')
  return (
    <Svg viewBox="0 0 480 480" width={size} height={size} fill={color ?? String(ink)}>
      <Circle cx="115" cy="115" r="115" />
      <Rect x="0" y="251" width="229" height="229" rx="10" />
      <Path d="M251 10Q251 0 261 0H469Q479 0 479 10A228 228 0 0 1 261 228Q251 228 251 218Z" />
      <Path d="M251 262Q251 252 261 252A228 228 0 0 1 479 470Q479 480 469 480H261Q251 480 251 470Z" />
    </Svg>
  )
}

/** Bottom sheet (web <dialog> sheets): dim backdrop, rounded-top surface. Tap outside / back closes. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  const insets = useSafeAreaInsets()
  return (
    <Modal visible={open} transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <Pressable className="flex-1 bg-black/50" onPress={onClose} accessibilityLabel="Close" />
      <View className="gap-2 rounded-t-[28px] bg-surface p-5" style={{ paddingBottom: Math.max(20, insets.bottom + 12) }}>
        {title ? <Text className="mb-1 text-center font-sans-semibold text-base text-ink">{title}</Text> : null}
        {children}
      </View>
    </Modal>
  )
}

/** Required on every screen showing CoinGecko data (track rule + attribution guide). */
export const CoinGeckoNote = () => <Text className="font-sans text-xs text-muted">Rates: Data by CoinGecko</Text>
/** Required next to CoinGecko onchain (GeckoTerminal) data, per the CoinGecko attribution guide. */
export const GeckoTerminalNote = () => <Text className="font-sans text-xs text-muted">On-chain data provided by GeckoTerminal</Text>

/** CoinGecko token label (market.ts verdict). Put GeckoTerminalNote on the same screen. */
export function SafeLabel({ v }: { v: Verdict }) {
  const [cls, text] = {
    listed: ['text-good', 'Listed on CoinGecko'],
    caution: ['text-warn', `Be careful: ${v.reason}`],
    unknown: ['text-muted', 'Unknown token — not on CoinGecko'],
  }[v.kind]
  return <Text numberOfLines={1} className={`font-sans-semibold text-xs ${cls}`}>{text}</Text>
}

/** Quiet centered empty state; optional Kinko on top. */
export const Empty = ({ children, kinko }: { children: ReactNode; kinko?: boolean }) => (
  <View className="items-center gap-3 py-10">
    {kinko ? <Kinko mood="calm" size={96} /> : null}
    <Text className="text-center font-sans text-base text-muted">{children}</Text>
  </View>
)
