declare module '*.css'
// Matrix helper inside react-native-qrcode-svg (its `qrcode` dep isn't reachable directly under pnpm). Used by core/PayQr.
declare module 'react-native-qrcode-svg/src/genMatrix' {
  const genMatrix: (value: string, errorCorrectionLevel: 'L' | 'M' | 'Q' | 'H') => number[][]
  export default genMatrix
}
