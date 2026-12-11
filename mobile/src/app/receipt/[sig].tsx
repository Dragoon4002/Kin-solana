import { router, useLocalSearchParams, type Href } from 'expo-router'
import { useState } from 'react'
import { Share, View } from 'react-native'
import { ReceiptTicket, type Receipt } from '../../components/receipt/ReceiptTicket'
import { Button, CoinGeckoNote, Screen } from '../../components/ui'
import { useAccount } from '../../lib/chain/account'
import { explorerTx, toAddress, WEB_URL } from '../../lib/chain/chain'
import { formatMoney } from '../../lib/chain/money'
import { shortAddr } from '../../lib/chain/names'
import { parseAmt } from '../../lib/links/payLink'
import { useRates } from '../../lib/rates'
import { categoryOf, noteOf, setCategory, setNote, type Category } from '../../lib/ui/categories'

// Shown right after a send (send.tsx): the paper ticket, built from what we just sent (no reload).
// `to` = @name or raw account, `amt` = dollar base units, `ms` = settle time. Older payments open /details/<sig>.
export default function ReceiptPage() {
  const { sig = '', to = '', amt, ms } = useLocalSearchParams<{ sig: string; to?: string; amt?: string; ms?: string }>()
  const profile = useAccount().profile
  useRates()
  const [at] = useState(() => new Date())
  const [cat, setCat] = useState<Category>(() => categoryOf(sig))
  const toA = toAddress(to) ?? undefined
  const r: Receipt = {
    explorer: explorerTx(sig),
    amount: parseAmt(amt ?? null) ?? 0n,
    from: profile?.name ? `@${profile.name}` : profile ? shortAddr(profile.address) : 'you',
    to: toA ? shortAddr(toA) : to ? `@${to}` : 'someone',
    fromA: profile?.address,
    toA,
    out: true,
    at,
    ok: true,
  }

  const share = () => {
    const join = profile?.name ? `${WEB_URL}/?ref=${encodeURIComponent(profile.name)}` : WEB_URL
    Share.share({ message: `Paid ${formatMoney(r.amount)} to ${r.to} with Kin. Delivered ✓\nCheck it: ${r.explorer}\n${join}` }).catch(() => {})
  }

  return (
    <Screen wide back="/home" title="Receipt" footer={<Button onPress={() => router.replace('/home' as Href)}>Done</Button>}>
      <ReceiptTicket
        hash={sig}
        r={r}
        ms={Number(ms) || 0}
        note={noteOf(sig)}
        onNote={(n) => setNote(sig, n)}
        cat={cat}
        onCategory={(c) => (setCategory(sig, c.id), setCat(c))}
        onShare={share}
      />
      <View className="px-6">
        <CoinGeckoNote />
      </View>
    </Screen>
  )
}
