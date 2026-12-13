import { useId, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'
import { useCSSVariable } from 'uniwind'

// Web `.glass` / `.edge` (zen globals.css). Drop inside a rounded Pressable as its first child.
// Ring: --gb-page (white) brighter at top-left (40%) and bottom-right (30%), dim at the other corners, plus a soft glow.
// `glass` also paints the frosted fill (8% → 2%); `edge` is ring only (cards that keep their own bg).
// ponytail: web uses a conic ring + blur(5px) glow; RN SVG gets a diagonal gradient + a wide faint stroke as the glow.
export function GlassRing({ radius, glass = false }: { radius: number; glass?: boolean }) {
  const [size, setSize] = useState({ w: 0, h: 0 })
  const c = String(useCSSVariable('--color-gb-page') ?? '#ffffff')
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  const { w, h } = size
  const r = Math.min(radius, h / 2)
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {w ? (
        <Svg width={w} height={h}>
          <Defs>
            <LinearGradient id={`ring${id}`} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={c} stopOpacity={0.4} />
              <Stop offset="0.45" stopColor={c} stopOpacity={0.1} />
              <Stop offset="0.6" stopColor={c} stopOpacity={0.15} />
              <Stop offset="1" stopColor={c} stopOpacity={0.3} />
            </LinearGradient>
            <LinearGradient id={`fill${id}`} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={c} stopOpacity={0.08} />
              <Stop offset="1" stopColor={c} stopOpacity={0.02} />
            </LinearGradient>
          </Defs>
          {glass ? <Rect width={w} height={h} rx={r} fill={`url(#fill${id})`} /> : null}
          <Rect x={1.5} y={1.5} width={w - 3} height={h - 3} rx={r - 1.5} fill="none" stroke={`url(#ring${id})`} strokeWidth={3} opacity={0.35} />
          <Rect x={0.75} y={0.75} width={w - 1.5} height={h - 1.5} rx={r - 0.75} fill="none" stroke={`url(#ring${id})`} strokeWidth={1.5} />
        </Svg>
      ) : null}
    </View>
  )
}

/** Web `.glass` drop shadow. */
export const GLASS_SHADOW = { boxShadow: '0 8px 20px -8px rgba(0, 0, 0, 0.5)' } as const
