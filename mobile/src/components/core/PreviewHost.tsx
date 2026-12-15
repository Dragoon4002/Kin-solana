import { useEffect, useState } from 'react'
import { Text, View } from 'react-native'
import { setPreviewHandler } from '../../lib/chain/account'
import type { Preview } from '../../lib/chain/preview'
import { Button, Money, Row, Sheet } from '../ui'

const units = (n: bigint, decimals: number) => (Number(n) / 10 ** decimals).toLocaleString(undefined, { maximumFractionDigits: decimals })
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`

/** Mounted once in _layout. Every write that moves money out shows this before the wallet opens. */
export function PreviewHost() {
  const [open, setOpen] = useState<{ p: Preview; done: (ok: boolean) => void } | null>(null)
  useEffect(() => {
    setPreviewHandler((p) => new Promise((done) => setOpen({ p, done })))
    return () => setPreviewHandler(null)
  }, [])
  const close = (ok: boolean) => {
    open?.done(ok)
    setOpen(null)
  }
  const p = open?.p
  return (
    <Sheet open={!!p} onClose={() => close(false)} title="Check before you approve">
      {p ? (
        <>
          <View className="-mx-5">
            {p.usdc < 0n ? <Row title="You send" trail={<Money units={-p.usdc} />} /> : null}
            {p.tokens.map((t) => (
              <Row
                key={t.mint}
                title={t.amount < 0n ? (t.decimals === 0 ? 'You send a collectible' : 'You send') : 'You get'}
                sub={short(t.mint)}
                trail={`${units(t.amount < 0n ? -t.amount : t.amount, t.decimals)}`}
              />
            ))}
            {p.sol < 0n ? <Row title="Network cost" sub="Fee + storage, paid in SOL" trail={`${units(-p.sol, 9)} SOL`} /> : null}
          </View>
          {p.warnings.map((w) => (
            <Text key={w} className="font-sans text-sm text-bad">
              {w}
            </Text>
          ))}
          <Button title="Continue to wallet" onPress={() => close(true)} className="mt-2" />
          <Button title="Cancel" kind="ghost" onPress={() => close(false)} />
        </>
      ) : null}
    </Sheet>
  )
}
