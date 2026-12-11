import * as Haptics from 'expo-haptics'
import { useState } from 'react'
import { Text, View } from 'react-native'
import Svg, { G, Line as SvgLine, Path, Rect } from 'react-native-svg'
import { useCSSVariable } from 'uniwind'

// Price charts for Practice + Trade, drawn with react-native-svg (no chart lib).
// Drag a finger across to read a point (light haptic per step).

type Pt = { t: number; v: number }

function useScrub(n: number, width: number) {
  const [i, setI] = useState<number | null>(null)
  const at = (x: number) => Math.max(0, Math.min(n - 1, Math.round((x / width) * (n - 1))))
  const move = (x: number) => {
    const next = at(x)
    if (next !== i) Haptics.selectionAsync().catch(() => {})
    setI(next)
  }
  const handlers = {
    onStartShouldSetResponder: () => true,
    onMoveShouldSetResponder: () => true,
    onResponderTerminationRequest: () => false,
    onResponderGrant: (e: { nativeEvent: { locationX: number } }) => move(e.nativeEvent.locationX),
    onResponderMove: (e: { nativeEvent: { locationX: number } }) => move(e.nativeEvent.locationX),
    onResponderRelease: () => setI(null),
  }
  return { i, handlers }
}

const when = (t: number) => new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

/** Line chart. `fmt` renders the scrubbed value. */
export function LineChart({ points, height = 180, fmt }: { points: Pt[]; height?: number; fmt: (v: number) => string }) {
  const [good, bad, muted] = useCSSVariable(['--color-good', '--color-bad', '--color-muted']) as string[]
  const [w, setW] = useState(0)
  const { i, handlers } = useScrub(points.length, w)
  if (points.length < 2) return <View style={{ height }} />
  const vs = points.map((p) => p.v)
  const lo = Math.min(...vs)
  const hi = Math.max(...vs)
  const y = (v: number) => (hi === lo ? height / 2 : 8 + (1 - (v - lo) / (hi - lo)) * (height - 16))
  const x = (k: number) => (k / (points.length - 1)) * w
  const d = points.map((p, k) => `${k ? 'L' : 'M'}${x(k).toFixed(1)},${y(p.v).toFixed(1)}`).join('')
  const color = vs[vs.length - 1] >= vs[0] ? good : bad
  const sel = i === null ? null : points[i]
  return (
    <View className="gap-1">
      <Text className="h-5 font-sans text-xs text-muted">{sel ? `${fmt(sel.v)} · ${when(sel.t)}` : ''}</Text>
      <View style={{ height }} onLayout={(e) => setW(e.nativeEvent.layout.width)} {...handlers}>
        {w > 0 && (
          <Svg width={w} height={height}>
            <Path d={`${d}L${w},${height}L0,${height}Z`} fill={color} opacity={0.08} />
            <Path d={d} stroke={color} strokeWidth={2} fill="none" />
            {sel && <SvgLine x1={x(i!)} x2={x(i!)} y1={0} y2={height} stroke={muted} strokeWidth={1} />}
          </Svg>
        )}
      </View>
    </View>
  )
}

/** Tiny 7-day sparkline for list rows. */
export function Spark({ values, width = 72, height = 28 }: { values: number[]; width?: number; height?: number }) {
  const [good, bad] = useCSSVariable(['--color-good', '--color-bad']) as string[]
  if (values.length < 2) return <View style={{ width, height }} />
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const d = values
    .map((v, k) => `${k ? 'L' : 'M'}${((k / (values.length - 1)) * width).toFixed(1)},${(hi === lo ? height / 2 : (1 - (v - lo) / (hi - lo)) * height).toFixed(1)}`)
    .join('')
  return (
    <Svg width={width} height={height}>
      <Path d={d} stroke={values[values.length - 1] >= values[0] ? good : bad} strokeWidth={1.5} fill="none" />
    </Svg>
  )
}

/** Candles from GeckoTerminal OHLCV rows [unix s, o, h, l, c, v] (newest first, as the API returns). */
export function Candles({ rows, height = 200, fmt }: { rows: [number, number, number, number, number, number][]; height?: number; fmt: (v: number) => string }) {
  const [good, bad, muted] = useCSSVariable(['--color-good', '--color-bad', '--color-muted']) as string[]
  const [w, setW] = useState(0)
  const data = [...rows].reverse()
  const { i, handlers } = useScrub(data.length, w)
  if (data.length < 2) return <View style={{ height }} />
  const lo = Math.min(...data.map((r) => r[3]))
  const hi = Math.max(...data.map((r) => r[2]))
  const y = (v: number) => (hi === lo ? height / 2 : 4 + (1 - (v - lo) / (hi - lo)) * (height - 8))
  const step = w / data.length
  const body = Math.max(1, step * 0.6)
  const sel = i === null ? null : data[i]
  return (
    <View className="gap-1">
      <Text className="h-5 font-sans text-xs text-muted">
        {sel ? `O ${fmt(sel[1])}  H ${fmt(sel[2])}  L ${fmt(sel[3])}  C ${fmt(sel[4])} · ${when(sel[0] * 1000)}` : ''}
      </Text>
      <View style={{ height }} onLayout={(e) => setW(e.nativeEvent.layout.width)} {...handlers}>
        {w > 0 && (
          <Svg width={w} height={height}>
            {data.map(([t, o, h, l, c], k) => {
              const cx = k * step + step / 2
              const col = c >= o ? good : bad
              return (
                <G key={t}>
                  <SvgLine x1={cx} x2={cx} y1={y(h)} y2={y(l)} stroke={col} strokeWidth={1} />
                  <Rect x={cx - body / 2} y={y(Math.max(o, c))} width={body} height={Math.max(1, Math.abs(y(o) - y(c)))} fill={col} />
                </G>
              )
            })}
            {sel && <SvgLine x1={i! * step + step / 2} x2={i! * step + step / 2} y1={0} y2={height} stroke={muted} strokeWidth={1} />}
          </Svg>
        )}
      </View>
    </View>
  )
}
