import * as Haptics from 'expo-haptics'
import { useEffect, useState, type ReactNode } from 'react'
import { Animated, Easing, Modal, Pressable, Share, Text, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { G, Path, Rect, Svg } from 'react-native-svg'
import { Ico } from '../Ico'
import { Kinko, type Look } from './Kinko'
import { useAccount } from '../../lib/chain/account'
import { cardLink, type CardLink } from '../../lib/links/cardLink'

// Full-screen celebration (web components/kinko/Celebrate.tsx): confetti + Kinko cheering + serif headline.
// Reserve for real wins. Share = native share sheet: text + a /c link (card picture in previews, Blink on X).

const INK = '#1b1530' // --color-kinko-ink
const COLORS = ['#f2b830', '#ec5a7c', '#3b8cf0', '#6c4ee0', '#ffffff']
// Deterministic spread (same maths as web).
const PIECES = Array.from({ length: 32 }, (_, i) => ({
  left: (i * 37) % 100,
  delay: ((i * 7) % 20) * 100,
  dur: (2.6 + ((i * 13) % 10) / 6) * 1000,
  rot: (i * 47) % 180,
  color: COLORS[i % COLORS.length],
  wide: i % 3 === 0,
}))
const GIFT_MS = 1100

function Piece({ p, h }: { p: (typeof PIECES)[number]; h: number }) {
  const [v] = useState(() => new Animated.Value(0))
  useEffect(() => {
    const a = Animated.loop(Animated.timing(v, { toValue: 1, duration: p.dur, delay: p.delay, easing: Easing.linear, useNativeDriver: true }))
    a.start()
    return () => a.stop()
  }, [v, p])
  const translateY = v.interpolate({ inputRange: [0, 1], outputRange: [-0.1 * h, 1.1 * h] })
  const rotate = v.interpolate({ inputRange: [0, 1], outputRange: [`${p.rot}deg`, `${p.rot + 540}deg`] })
  return (
    <Animated.View
      style={{ position: 'absolute', top: -32, left: `${p.left}%`, width: p.wide ? 7 : 6, height: p.wide ? 7 : 22, borderRadius: 99, backgroundColor: p.color, transform: [{ translateY }, { rotate }] }}
    />
  )
}

/** Wrapped present that wiggles before the lid pops. */
function GiftBox() {
  const [v] = useState(() => new Animated.Value(0))
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: GIFT_MS, easing: Easing.inOut(Easing.ease), useNativeDriver: true }).start()
  }, [v])
  const rotate = v.interpolate({ inputRange: [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1], outputRange: ['0deg', '-6deg', '6deg', '-9deg', '9deg', '-12deg', '12deg', '0deg'] })
  const scale = v.interpolate({ inputRange: [0, 0.45, 0.9, 1], outputRange: [1, 1.06, 1.12, 1] })
  return (
    <Animated.View style={{ transform: [{ rotate }, { scale }] }}>
      <Svg viewBox="0 0 120 120" width={200} height={200}>
        <Rect x="18" y="52" width="84" height="58" rx="8" fill="#ec5a7c" />
        <Rect x="53" y="52" width="14" height="58" fill="#f2b830" />
        <G>
          <Path d="M60 36C44 12 26 30 60 36ZM60 36C76 12 94 30 60 36Z" fill="#f2b830" />
          <Rect x="10" y="36" width="100" height="20" rx="6" fill="#ec5a7c" />
          <Rect x="53" y="36" width="14" height="20" fill="#f2b830" />
        </G>
      </Svg>
    </Animated.View>
  )
}

function Pop({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  const [v] = useState(() => new Animated.Value(0))
  useEffect(() => {
    Animated.spring(v, { toValue: 1, delay, friction: 5, tension: 120, useNativeDriver: true }).start()
  }, [v, delay])
  return <Animated.View style={{ opacity: v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 1, 1] }), transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }] }}>{children}</Animated.View>
}

export function Celebrate({ open, title, amount, subtitle, onClose, shareText, started, ended, look, intro, card }: {
  open: boolean; title: string; amount?: string; subtitle?: string; onClose: () => void; shareText?: string
  /** Card for the share link; default = a `win` card of title + subtitle. */ card?: CardLink
  started?: string; ended?: string; look?: Look
  /** "gift" = a wrapped box wiggles first, then the confetti. */ intro?: 'gift'
}) {
  const insets = useSafeAreaInsets()
  const { height } = useWindowDimensions()
  const [wrapped, setWrapped] = useState(intro === 'gift')

  useEffect(() => {
    if (!open) return
    if (!wrapped) return void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    const t = setTimeout(() => setWrapped(false), GIFT_MS)
    return () => clearTimeout(t)
  }, [open, wrapped])

  const me = useAccount().profile?.name
  const text = shareText ?? [title, amount].filter(Boolean).join(' ')
  const link = cardLink({ kind: 'win', title, sub: subtitle?.slice(0, 60), look, pay: me, ...card })

  return (
    <Modal visible={open} animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View className="flex-1 overflow-hidden bg-fun-1">
        {wrapped ? (
          <View className="flex-1 items-center justify-center gap-6">
            <GiftBox />
            <Text className="font-display text-3xl text-fun-ink">Opening your gift…</Text>
          </View>
        ) : (
          <>
            <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
              {PIECES.map((p, i) => <Piece key={i} p={p} h={height} />)}
            </View>
            <View className="flex-1 px-6" style={{ paddingTop: Math.max(16, insets.top), paddingBottom: Math.max(24, insets.bottom) }}>
              <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" className="-ml-1 size-11 items-center justify-center rounded-full active:opacity-80" style={{ backgroundColor: INK }}>
                <Ico name="close" color="#ffffff" />
              </Pressable>

              <View className="flex-1 items-center justify-center gap-3">
                <Pop><Kinko look={look} mood="celebrate" size={220} /></Pop>
                <Text className="mt-2 text-center font-display text-4xl text-fun-ink">{title}</Text>
                {amount ? <Pop delay={250}><Text className="font-display text-6xl text-fun-ink">{amount}</Text></Pop> : null}
                {subtitle ? <Text className="max-w-72 text-center font-sans-medium text-base text-fun-ink opacity-90">{subtitle}</Text> : null}
                {started || ended ? (
                  <View className="mt-4 w-full max-w-72 flex-row justify-center">
                    {[['Started', started], ['Ended', ended]].filter(([, v]) => v).map(([k, v], i) => (
                      <View key={k} className={`flex-1 px-3 ${i ? 'border-l border-fun-ink/30' : ''}`}>
                        <Text className="font-sans-semibold text-[10px] uppercase tracking-widest text-fun-ink opacity-75">{k}</Text>
                        <Text className="font-sans-semibold text-sm text-fun-ink">{v}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>

              <Pressable onPress={() => Share.share({ message: `${text} ${link}` }).catch(() => {})} accessibilityRole="button" className="h-14 items-center justify-center rounded-full active:opacity-90" style={{ backgroundColor: INK }}>
                <Text className="font-sans-semibold text-base text-fun-ink">Share to friends</Text>
              </Pressable>
            </View>
          </>
        )}
      </View>
    </Modal>
  )
}
