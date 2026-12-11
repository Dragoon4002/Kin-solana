import { Circle, ClipPath, Defs, G, Path, Rect, Svg } from 'react-native-svg'
import genMatrix from 'react-native-qrcode-svg/src/genMatrix'
import { MyKinko } from '../kinko/PersonKinko'

// Kin's one payment QR (web components/core/PayQr.tsx + lib/ui/qrArt.ts): round dots, rounded eyes, my Kinko in
// the middle. Always dark-on-light so every camera reads it. High error correction (H) so the cleared center still reads.
const QR_INK = '#1b1530'
const QR_BG = '#ffffff'
const QUIET = 4

function qrArt(text: string) {
  const rows = genMatrix(text, 'H')
  const size = rows.length
  const c = size / 2
  const logo = size * 0.26
  const eyes: [number, number][] = [[0, 0], [size - 7, 0], [0, size - 7]]
  const inEye = (x: number, y: number) => eyes.some(([ex, ey]) => x >= ex && x < ex + 7 && y >= ey && y < ey + 7)
  const r = 0.46
  let dots = ''
  rows.forEach((row, y) =>
    row.forEach((on, x) => {
      if (!on || inEye(x, y) || Math.hypot(x + 0.5 - c, y + 0.5 - c) < logo / 2 + 0.5) return
      dots += `M${x + 0.5 - r} ${y + 0.5}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`
    }),
  )
  return { size, dots, eyes, c, logo }
}

/** Styled QR for `text` at `size` px (square, includes its own white quiet zone). */
export function PayQr({ text, label, size: px = 260 }: { text: string; label: string; size?: number }) {
  const { size, dots, eyes, c, logo } = qrArt(text)
  const k = logo * 0.96
  const full = size + 2 * QUIET
  return (
    <Svg viewBox={`${-QUIET} ${-QUIET} ${full} ${full}`} width={px} height={px} accessibilityLabel={label}>
      <Defs>
        <ClipPath id="kin-qr-badge">
          <Circle cx={c} cy={c} r={logo / 2} />
        </ClipPath>
      </Defs>
      <Rect x={-QUIET} y={-QUIET} width={full} height={full} fill={QR_BG} />
      <Path d={dots} fill={QR_INK} />
      {eyes.map(([x, y]) => (
        <G key={`${x}-${y}`}>
          <Rect x={x + 0.5} y={y + 0.5} width={6} height={6} rx={1.8} fill="none" stroke={QR_INK} strokeWidth={1} />
          <Rect x={x + 2} y={y + 2} width={3} height={3} rx={1} fill={QR_INK} />
        </G>
      ))}
      <Circle cx={c} cy={c} r={logo / 2} fill={QR_BG} />
      <G clipPath="url(#kin-qr-badge)">
        <G transform={`translate(${c - k / 2} ${c - k / 2})`}>
          <MyKinko avatar viewBox="20 -16 160 160" size={k} />
        </G>
      </G>
    </Svg>
  )
}

