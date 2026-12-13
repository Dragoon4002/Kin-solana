import { useId, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg'
import { useCSSVariable } from 'uniwind'

// Web `.glass` / `.edge` (zen globals.css). Drop inside a rounded Pressable as its first child.
// Ring: --gb-page (white) brighter at top-left (40%) and bottom-right (30%), dim at the other corners, plus a soft glow.
// `glass` also paints the frosted fill (8% → 2%); `edge` is ring only (cards that keep their own bg).
// `notch` bites a circle out of the top/bottom edge (centre NOTCH.off outside it) so a round button can sit in it;
// fill, glass and ring all follow the bite. `solid` paints --color-surface under the glass (the card then has no bg).
// ponytail: web uses a conic ring + blur(5px) glow; RN SVG gets a diagonal gradient + a wide faint stroke as the glow.
/** Bite around a 56 px round button whose centre sits `off` px outside the card edge (6 px clearance). */
export const NOTCH = { r: 34, off: 8 }

/** Rounded rect, inset by `i`, with an optional circular notch at the top or bottom centre. */
function shape(w: number, h: number, r: number, i: number, notch?: 'top' | 'bottom') {
  const [L, T, R, B, c] = [i, i, w - i, h - i, Math.max(0, r - i)]
  const nr = NOTCH.r + i
  const a = Math.sqrt(nr * nr - (NOTCH.off + i) ** 2) // half the bite's width along the edge
  const bite = (from: number, to: number, y: number) => ` L${from},${y} A${nr},${nr} 0 0 0 ${to},${y}`
  return (
    `M${L + c},${T}` +
    (notch === 'top' ? bite(w / 2 - a, w / 2 + a, T) : '') +
    ` L${R - c},${T} A${c},${c} 0 0 1 ${R},${T + c} L${R},${B - c} A${c},${c} 0 0 1 ${R - c},${B}` +
    (notch === 'bottom' ? bite(w / 2 + a, w / 2 - a, B) : '') +
    ` L${L + c},${B} A${c},${c} 0 0 1 ${L},${B - c} L${L},${T + c} A${c},${c} 0 0 1 ${L + c},${T} Z`
  )
}

export function GlassRing({ radius, glass = false, solid = false, notch }: { radius: number; glass?: boolean; solid?: boolean; notch?: 'top' | 'bottom' }) {
  const [size, setSize] = useState({ w: 0, h: 0 })
  const c = String(useCSSVariable('--color-gb-page') ?? '#ffffff')
  const surface = String(useCSSVariable('--color-surface') ?? '#2a2a2a')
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
          {solid ? <Path d={shape(w, h, r, 0, notch)} fill={surface} /> : null}
          {glass ? <Path d={shape(w, h, r, 0, notch)} fill={`url(#fill${id})`} /> : null}
          <Path d={shape(w, h, r, 1.5, notch)} fill="none" stroke={`url(#ring${id})`} strokeWidth={3} opacity={0.35} />
          <Path d={shape(w, h, r, 0.75, notch)} fill="none" stroke={`url(#ring${id})`} strokeWidth={1.5} />
        </Svg>
      ) : null}
    </View>
  )
}

/** Web `.glass` drop shadow. */
export const GLASS_SHADOW = { boxShadow: '0 8px 20px -8px rgba(0, 0, 0, 0.5)' } as const
