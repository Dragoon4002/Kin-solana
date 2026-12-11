import { isSignature, type Signature } from '@solana/kit'
import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams, type Href } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { Share, Text, View } from 'react-native'
import { SlotNote, SlotWait } from '../../components/receipt/Slip'
import { ReceiptTicket, type Receipt } from '../../components/receipt/ReceiptTicket'
import { Button, CoinGeckoNote, Screen } from '../../components/ui'
import { useAccount } from '../../lib/chain/account'
import { explorerTx, rpc, USDC_MINT, WEB_URL, type Address } from '../../lib/chain/chain'
import { describe } from '../../lib/chain/counterparty'
import { formatMoney } from '../../lib/chain/money'
import { nameOf, shortAddr } from '../../lib/chain/names'
import { eventsFromLogs } from '../../lib/chain/programs'
import { useRates } from '../../lib/rates'
import { categoryOf, noteOf, setCategory, setNote } from '../../lib/ui/categories'

// Receipt (web details/Proof.tsx). Proof of payment (public record) lives ONLY here: the ticket's Verify pill.
// Skipped vs web: picture share card, "sent" sound, pull-to-tear.

/** Who sent and who got dollars in payment `sig`: biggest loser → biggest gainer. */
async function load(sig: Signature, me?: Address): Promise<Receipt> {
  const tx = await rpc.getTransaction(sig, { maxSupportedTransactionVersion: 0, encoding: 'json', commitment: 'confirmed' }).send()
  if (!tx?.meta) throw new Error('receipt not found')
  const delta = new Map<Address, bigint>() // owner → dollar change
  const add = (b: { owner?: Address; mint: Address; uiTokenAmount: { amount: string } }, sign: bigint) => {
    if (b.mint === USDC_MINT && b.owner) delta.set(b.owner, (delta.get(b.owner) ?? 0n) + sign * BigInt(b.uiTokenAmount.amount))
  }
  tx.meta.preTokenBalances?.forEach((b) => add(b, -1n))
  tx.meta.postTokenBalances?.forEach((b) => add(b, 1n))
  const rows = [...delta].sort((x, y) => (x[1] < y[1] ? -1 : 1))
  const [fromA, sent] = rows[0] ?? []
  const [toA, got] = rows.at(-1) ?? []
  const events = eventsFromLogs(tx.meta.logMessages ?? [])
  // A Kin record on one side (held money, allowance) has no @name: say what it was for.
  const side = async (a: Address | undefined, dir: 'in' | 'out') => {
    const n = a ? await nameOf(a).catch(() => '') : ''
    return n ? `@${n}` : (a && a !== me && (await describe(events, dir))) || (a ? shortAddr(a) : 'someone')
  }
  const [from, to] = await Promise.all([side(fromA, 'in'), side(toA, 'out')])
  return {
    explorer: explorerTx(sig),
    amount: got && got > 0n ? got : sent && sent < 0n ? -sent : 0n,
    from,
    to,
    fromA,
    toA,
    out: !!me && fromA === me,
    at: new Date(Number(tx.blockTime ?? 0) * 1000),
    ok: !tx.meta.err,
  }
}

const Page = ({ children }: { children: ReactNode }) => (
  <Screen wide back="/activity" title="Receipt">
    <View className="px-4">{children}</View>
  </Screen>
)

export default function Details() {
  const { sig = '' } = useLocalSearchParams<{ sig: string }>()
  const hash = isSignature(sig) ? sig : null
  const me = useAccount().profile?.address
  useRates()
  const q = useQuery({ queryKey: ['details', hash, me], queryFn: () => load(hash!, me), enabled: !!hash })
  const [cat, setCat] = useState(() => (hash ? categoryOf(hash) : null))
  const r = q.data

  if (!hash || q.isError)
    return (
      <Page>
        <SlotNote title="RECEIPT NOT FOUND">We couldn&apos;t find this receipt. Your money is safe.</SlotNote>
      </Page>
    )
  if (!r)
    return (
      <Page>
        <SlotWait text="Printing receipt in a sec" />
      </Page>
    )

  if (!r.ok) {
    // Try again must never pay a Kin record directly: only a real person (named or a plain account).
    const to = r.to.startsWith('@') ? r.to.slice(1) : r.toA && r.to === shortAddr(r.toA) ? r.toA : ''
    const note = noteOf(hash)
    const again = to ? `/send?to=${to}&amt=${r.amount}${note ? `&note=${encodeURIComponent(note)}` : ''}` : '/send'
    return (
      <Page>
        <SlotNote title="DIDN'T GO THROUGH" bad>
          <Text className="text-center font-sans text-sm text-muted">Money not moved. Nothing left your balance.</Text>
          {r.amount > 0n ? (
            <View className="mt-2 rounded-2xl bg-surface-2 px-4 py-3">
              <Text className="font-sans text-sm text-ink">
                Sending <Text className="font-sans-bold">{formatMoney(r.amount)}</Text> to <Text className="font-sans-bold">{r.to}</Text>
              </Text>
            </View>
          ) : null}
          <View className="mt-4 w-full">
            <Button title="Try again" onPress={() => router.push(again as Href)} />
          </View>
        </SlotNote>
      </Page>
    )
  }

  const money = formatMoney(r.amount)
  const share = () =>
    Share.share({
      message: `${r.out ? `Paid ${money} to ${r.to}` : `Got ${money} from ${r.from}`} with Kin. Delivered ✓\nCheck it: ${r.explorer}\n${WEB_URL}/details?tx=${hash}`,
    }).catch(() => {})

  return (
    <Screen wide back="/activity" title="Receipt">
      <ReceiptTicket hash={hash} r={r} note={noteOf(hash)} onNote={(n) => setNote(hash, n)}
        cat={r.out ? cat : null} onCategory={(c) => (setCategory(hash, c.id), setCat(c))} onShare={share} />
      <View className="px-6">
        <CoinGeckoNote />
      </View>
    </Screen>
  )
}
