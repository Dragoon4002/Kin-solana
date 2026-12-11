import { useFocusEffect } from 'expo-router'
import { useCallback, useMemo, useState } from 'react'
import { Animated, Easing, PanResponder, useWindowDimensions, type LayoutChangeEvent } from 'react-native'

export type Seg = 'activity' | 'people'

const EASE = Easing.bezier(0.2, 0.8, 0.2, 1) // web --xp-ease

/**
 * Home's expanding sheet (web components/home/HomeDrawer.tsx `useExpand`). LOCKED, see docs/UI-LOCKS.md #1.
 * Balance card and slot are equal `flex: 1` + `minHeight: 0` items; the sheet sits absolutely in the slot, bottom-pinned.
 * `p` 0..1 only changes the sheet's height (slot → whole box), so it grows upward OVER the card and pills, which never move.
 * Drag the handle: follows the finger, then eases to the nearer end; a tap opens. Fully open → `onOpen` (navigates to the
 * full Activity / People page); `p` resets when Home loses focus, so it's back at rest on return.
 */
export function useExpand(onOpen: () => void) {
  const [p] = useState(() => new Animated.Value(0))
  const [box, setBox] = useState(0)
  const [slot, setSlot] = useState(0)
  const winH = useWindowDimensions().height

  const to = useCallback(
    (v: 0 | 1) => {
      Animated.timing(p, { toValue: v, duration: 380, easing: EASE, useNativeDriver: false }).start(
        ({ finished }) => finished && v === 1 && onOpen(),
      )
    },
    [p, onOpen],
  )

  // ponytail: p0 is always 0 (the sheet never rests open on mobile; open = navigate), so drag maps straight from 0.
  const pan = useMemo(() => {
    const drag = (dy: number) => Math.min(1, Math.max(0, -dy / (winH * 0.5))) // half a screen of finger travel = fully open
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderGrant: () => p.stopAnimation(),
      onPanResponderMove: (_, g) => p.setValue(drag(g.dy)),
      onPanResponderRelease: (_, g) => to(drag(g.dy) > 0.25 ? 1 : 0),
      onPanResponderTerminate: () => to(0),
    })
  }, [p, winH, to])

  useFocusEffect(useCallback(() => () => p.setValue(0), [p]))

  return {
    to,
    grab: pan.panHandlers,
    onBox: (e: LayoutChangeEvent) => setBox(e.nativeEvent.layout.height),
    onSlot: (e: LayoutChangeEvent) => setSlot(e.nativeEvent.layout.height),
    /** Sheet height: exactly the slot at rest, the whole Home box (slot + everything above it) when open. */
    height: p.interpolate({ inputRange: [0, 1], outputRange: [slot, Math.max(slot, box)] }),
    p,
  }
}
