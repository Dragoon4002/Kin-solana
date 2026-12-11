import * as Haptics from 'expo-haptics'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AccessibilityInfo, Animated, Easing, PanResponder, Pressable, Text, View } from 'react-native'
import { formatMoney } from '../../lib/chain/money'
import { humanError } from '../../lib/chain/errors'
import { Stamp } from '../receipt/Slip'
import { Button, ErrorText, Screen } from '../ui'
import { BOX_H, BoxFront, Confetti, Floor, Lid, NoteFace } from './GiftNote'

// A ready gift arriving (web components/gift/GiftReveal.tsx, plain version): the box drops in → tap it → lid flies
// off, confetti, the money moves behind the animation (`onOpen`) → the note rises out → once it's in their balance,
// drag the note away in any direction (or tap the button) to leave. RN Animated (native driver) + PanResponder.

type Step = 'drop' | 'wait' | 'open'
type Money = 'idle' | 'working' | 'done' | 'error'
const AWAY = 110 // px of drag that sends the note off
const STAGE_H = 470

type Props = { amount: bigint; sender: string; msg: string; onOpen: () => Promise<unknown>; onLeave: () => void }

export function GiftReveal({ amount, sender, msg, onOpen, onLeave }: Props) {
  const [step, setStep] = useState<Step>('drop')
  const [money, setMoney] = useState<Money>('idle')
  const [err, setErr] = useState('')
  const still = useRef(false)
  const [drop] = useState(() => new Animated.Value(0))
  const [wiggle] = useState(() => new Animated.Value(0))
  const [pop] = useState(() => new Animated.Value(0))
  const [bits] = useState(() => new Animated.Value(0))
  const [rise] = useState(() => new Animated.Value(0))

  // Drop in (bounce), then idle wiggle until tapped.
  useEffect(() => {
    let loop: Animated.CompositeAnimation | undefined
    AccessibilityInfo.isReduceMotionEnabled().then((r) => {
      still.current = r
      Animated.timing(drop, { toValue: 1, duration: r ? 0 : 900, easing: Easing.bounce, useNativeDriver: true }).start(() => {
        setStep('wait')
        if (r) return
        loop = Animated.loop(
          Animated.sequence([
            Animated.delay(900),
            Animated.timing(wiggle, { toValue: -1, duration: 120, useNativeDriver: true }),
            Animated.timing(wiggle, { toValue: 1, duration: 160, useNativeDriver: true }),
            Animated.timing(wiggle, { toValue: -0.5, duration: 140, useNativeDriver: true }),
            Animated.timing(wiggle, { toValue: 0, duration: 120, useNativeDriver: true }),
          ]),
        )
        loop.start()
      })
    })
    return () => loop?.stop()
  }, [drop, wiggle])

  async function run() {
    setErr('')
    setMoney('working')
    try {
      await onOpen()
      setMoney('done')
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    } catch (e) {
      setErr(humanError(e))
      setMoney('error')
    }
  }

  function tap() {
    if (step !== 'wait') return
    setStep('open')
    wiggle.stopAnimation()
    wiggle.setValue(0)
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
    const ms = (n: number) => (still.current ? 0 : n)
    Animated.parallel([
      Animated.timing(pop, { toValue: 1, duration: ms(620), easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(bits, { toValue: 1, duration: ms(1100), easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.sequence([Animated.delay(ms(180)), Animated.spring(rise, { toValue: 1, friction: 6, tension: 60, useNativeDriver: true })]),
    ]).start()
    void run()
  }

  // Drag the note away once the money is in. JS-driven, so it lives on its own wrapper (rise is native-driven).
  const done = money === 'done'
  const [pan] = useState(() => new Animated.ValueXY())
  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => done && Math.hypot(g.dx, g.dy) > 6,
        onPanResponderMove: Animated.event([null, { dx: pan.x, dy: pan.y }], { useNativeDriver: false }),
        onPanResponderRelease: (_, g) => {
          if (Math.hypot(g.dx, g.dy) < AWAY) return Animated.spring(pan, { toValue: { x: 0, y: 0 }, useNativeDriver: false }).start()
          Animated.timing(pan, { toValue: { x: g.dx * 6, y: g.dy * 6 }, duration: 280, useNativeDriver: false }).start(onLeave)
        },
      }),
    [done, pan, onLeave],
  )

  const stage = {
    transform: [
      { translateY: drop.interpolate({ inputRange: [0, 1], outputRange: [-600, 0] }) },
      { rotate: drop.interpolate({ inputRange: [0, 1], outputRange: ['-14deg', '0deg'] }) },
      { rotate: wiggle.interpolate({ inputRange: [-1, 1], outputRange: ['-4deg', '4deg'] }) },
      { scale: pop.interpolate({ inputRange: [0, 0.35, 0.7, 1], outputRange: [1, 1.08, 0.98, 1] }) },
    ],
  }
  const lid = {
    opacity: pop.interpolate({ inputRange: [0, 0.6, 1], outputRange: [1, 1, 0] }),
    transform: [
      { translateX: pop.interpolate({ inputRange: [0, 1], outputRange: [0, 70] }) },
      { translateY: pop.interpolate({ inputRange: [0, 1], outputRange: [0, -220] }) },
      { rotate: pop.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '28deg'] }) },
    ],
  }
  const card = {
    opacity: rise.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0, 1, 1] }),
    transform: [
      { translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [220, 0] }) },
      { scale: rise.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) },
    ],
  }
  const drag = {
    transform: [...pan.getTranslateTransform(), { rotate: pan.x.interpolate({ inputRange: [-250, 250], outputRange: ['-10deg', '10deg'] }) }],
  }
  const label = `A gift from ${sender ? `@${sender}` : 'someone'}: ${formatMoney(amount)}.${msg ? ` ${msg}` : ''}`

  return (
    <Screen
      title="Your gift"
      scroll={false}
      footer={
        step === 'wait' ? (
          <Text className="text-center font-sans-semibold text-base text-muted">Tap the gift to open it</Text>
        ) : step !== 'open' ? null : (
          <>
            {money === 'working' ? <Text className="text-center font-sans text-sm text-muted" accessibilityLiveRegion="polite">Opening your gift… approve it in your wallet.</Text> : null}
            {money === 'error' ? (
              <>
                <ErrorText>{err}</ErrorText>
                <Button onPress={run}>Try again</Button>
              </>
            ) : null}
            {done ? (
              <>
                <Text className="text-center font-sans text-sm text-muted" accessibilityLiveRegion="polite">It’s in your balance. Swipe the note away when you’re done.</Text>
                <Button onPress={onLeave}>See my balance</Button>
              </>
            ) : null}
          </>
        )
      }
    >
      <View className="flex-1 items-center justify-center">
        <Pressable
          onPress={tap}
          disabled={step !== 'wait'}
          accessibilityRole="button"
          accessibilityLabel={step === 'wait' ? 'Open the gift' : label}
          style={{ width: 300, height: STAGE_H }}
        >
          <View className="absolute bottom-0 items-center" style={{ left: 35 }}>
            <Floor style={{ opacity: drop }} />
          </View>
          <Animated.View style={[{ position: 'absolute', inset: 0, alignItems: 'center' }, stage]}>
            {/* Note: starts inside the box, rises out after the pop. */}
            <Animated.View {...responder.panHandlers} style={[{ position: 'absolute', bottom: BOX_H - 6 }, drag]}>
              <Animated.View style={card}>
                <NoteFace to="You" amount={formatMoney(amount)} msg={msg} from={sender} />
                {done ? (
                  <View className="absolute right-1 top-4">
                    <Stamp tone="good">OPENED ✓</Stamp>
                  </View>
                ) : null}
              </Animated.View>
            </Animated.View>
            <View style={{ position: 'absolute', bottom: 8 }}>
              <BoxFront />
            </View>
            <View style={{ position: 'absolute', bottom: BOX_H + 2 }}>
              <Lid style={lid} />
            </View>
            <View style={{ position: 'absolute', bottom: BOX_H + 8, width: '100%' }}>
              <Confetti t={bits} />
            </View>
          </Animated.View>
        </Pressable>
      </View>
    </Screen>
  )
}
