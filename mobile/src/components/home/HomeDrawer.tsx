import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Animated, BackHandler, Easing, LayoutAnimation, PanResponder, View, type LayoutChangeEvent } from 'react-native'

export type Seg = 'activity' | 'people'

const EASE = Easing.bezier(0.2, 0.8, 0.2, 1) // web --xp-ease
const FULL = 0.95 // open sheet = 95% of Home's height

/**
 * Home's expanding sheet. Balance card and slot are equal `flex: 1` + `minHeight: 0` items; the sheet sits absolutely in
 * the slot, bottom-pinned. `p` 0..1 only changes the sheet's height (slot → 95% of Home), so it grows upward OVER the
 * card and pills, which never move. It rests open (full Activity / People live inside it): drag the header up or down,
 * it follows the finger, then a clear pull opens/closes and a nudge snaps back; tap the handle to toggle; Android back closes it.
 */
export function useExpand() {
  const [p] = useState(() => new Animated.Value(0))
  const [open, setOpenNow] = useState(false)
  // Contents stay mounted open or closed; the flip animates their layout (people grid ↔ list) over the sheet's travel.
  // ponytail: side effect in the updater (only on a real flip); a repeat configureNext in StrictMode is harmless.
  const setOpen = useCallback(
    (v: boolean) =>
      setOpenNow((o) => {
        if (o !== v) LayoutAnimation.configureNext(LayoutAnimation.create(380, 'easeInEaseOut', 'opacity'))
        return v
      }),
    [],
  )
  const [box, setBox] = useState(0)
  const [slot, setSlot] = useState(0)
  const full = Math.max(slot, box * FULL)

  const to = useCallback(
    (v: 0 | 1) => {
      if (v) setOpen(true) // swap in the full list as it starts rising
      Animated.timing(p, { toValue: v, duration: 380, easing: EASE, useNativeDriver: false }).start(
        ({ finished }) => finished && !v && setOpen(false),
      )
    },
    [p, setOpen],
  )

  const pan = useMemo(() => {
    const travel = Math.max(1, full - slot) // finger travel = sheet growth, so it tracks the finger
    const settle = (dy: number) =>
      p.stopAnimation((v) => {
        p.flattenOffset()
        const now = Math.min(1, Math.max(0, v)) // drag can overshoot; height/padding clamp it on screen
        p.setValue(now)
        // A clear pull (15% of the way) picks its direction; a small nudge snaps back to the nearer end.
        to(dy < -0.15 * travel ? 1 : dy > 0.15 * travel ? 0 : now > 0.5 ? 1 : 0)
      })
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderGrant: () => (p.stopAnimation(), p.extractOffset(), setOpen(true)),
      onPanResponderMove: (_, g) => p.setValue(-g.dy / travel),
      onPanResponderRelease: (_, g) => settle(g.dy),
      onPanResponderTerminate: () => settle(0),
    })
  }, [p, full, slot, to, setOpen])

  useEffect(() => {
    if (!open) return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => (to(0), true))
    return () => sub.remove()
  }, [open, to])

  return {
    to,
    open,
    grab: pan.panHandlers,
    onBox: (e: LayoutChangeEvent) => setBox(e.nativeEvent.layout.height),
    onSlot: (e: LayoutChangeEvent) => setSlot(e.nativeEvent.layout.height),
    /** Sheet height: exactly the slot at rest, 95% of Home when open. */
    height: p.interpolate({ inputRange: [0, 1], outputRange: [slot, full], extrapolate: 'clamp' }),
    /** Gap left above the open sheet, to keep its content clear of the status bar. */
    gap: box - full,
    p,
  }
}

/**
 * Drawer-only block (Moments, filters, search…): its height follows the sheet's progress `p` (0 → hidden, 1 → full),
 * so the list below slides down to make room instead of being swapped out. No `p` (stand-alone screens) = always shown.
 */
export function Reveal({ p, children }: { p?: Animated.Value; children: ReactNode }) {
  const [h, setH] = useState(0)
  if (!p) return <>{children}</>
  const t = p.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' })
  return (
    <Animated.View style={{ overflow: 'hidden', height: Animated.multiply(t, h), opacity: t }}>
      {/* absolute: measures its natural height even while the clip box is 0 tall */}
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0 }} onLayout={(e) => setH(e.nativeEvent.layout.height)}>
        {children}
      </View>
    </Animated.View>
  )
}
