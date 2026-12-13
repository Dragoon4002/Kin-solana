import { useCallback, useEffect, useMemo, useState } from 'react'
import { Animated, BackHandler, Easing, PanResponder, type LayoutChangeEvent } from 'react-native'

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
  const [open, setOpen] = useState(false)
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
    [p],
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
  }, [p, full, slot, to])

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
