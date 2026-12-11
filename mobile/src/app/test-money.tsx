import { lamports } from '@solana/kit'
import { useQuery } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { useState, type ReactNode } from 'react'
import { Linking, Text, View } from 'react-native'
import { Kinko } from '../components/kinko/Kinko'
import { CopyButton } from '../components/me/CopyButton'
import { Band, Button, CoinGeckoNote, IconTile, Money, Row, Screen, type IconName } from '../components/ui'
import { useAccount } from '../lib/chain/account'
import { getBalance } from '../lib/chain/activity'
import { rpc } from '../lib/chain/chain'
import { shortAddr } from '../lib/chain/names'
import { useRates } from '../lib/rates'

// Test-only helper for judges on devnet. This screen alone MAY say "devnet", "SOL", "USDC": the outside faucets
// use those words, so people need them to pick the right options there. Never link here from money flows.
// No web page: styled like the web landing "How it works" step cards + Me rows.

function Step({ n, icon, title, sub, children }: { n: number; icon: IconName; title: string; sub: string; children: ReactNode }) {
  return (
    <View className="gap-4 rounded-[28px] border border-line bg-surface p-5">
      <View className="flex-row gap-4">
        <IconTile name={icon} tone={n === 1 ? 'brand' : 'neutral'} />
        <View className="flex-1">
          <Text className="font-sans text-sm text-muted">Step {n}</Text>
          <Text className="font-sans-semibold text-base text-ink">{title}</Text>
          <Text className="mt-1 font-sans text-sm text-muted">{sub}</Text>
        </View>
      </View>
      {children}
    </View>
  )
}

export default function TestMoney() {
  const { profile } = useAccount()
  const address = profile?.address
  useRates()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  const bal = useQuery({
    queryKey: ['test-money', address],
    enabled: !!address,
    queryFn: async () => ({ sol: (await rpc.getBalance(address!).send()).value, usdc: await getBalance(address!) }),
  })

  async function airdrop() {
    if (!address) return
    setBusy(true)
    setNote(null)
    try {
      await rpc.requestAirdrop(address, lamports(1_000_000_000n)).send()
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      setNote('On its way. It shows up in a few seconds.')
      setTimeout(() => bal.refetch(), 3000)
    } catch {
      // Public faucet rate-limits often: fall back to the web faucet.
      setNote('The quick option is busy right now. Use the faucet page below.')
    } finally {
      setBusy(false)
    }
  }

  if (!address)
    return (
      <Screen title="Get test money" back="/">
        <View className="items-center gap-3 pt-10">
          <Kinko size={120} mood="calm" />
          <Text className="text-center font-display text-4xl leading-[44px] text-ink">Connect your account first</Text>
          <Text className="text-center font-sans text-base text-muted">Then come back here for free practice money.</Text>
        </View>
      </Screen>
    )

  return (
    <Screen wide title="Get test money" back="/me" footer={<Button title="Refresh balances" kind="secondary" busy={bal.isFetching} onPress={() => bal.refetch()} />}>
      <View className="items-center gap-2 px-5 pb-2">
        <Kinko size={120} mood="celebrate" />
        <Text className="text-center font-display text-4xl leading-[44px] text-ink">Free practice money</Text>
        <Text className="text-center font-sans text-base text-muted">Kin runs on Solana devnet for now. Both kinds of test money are free.</Text>
      </View>

      <Band>Now</Band>
      <Row title="Test dollars" sub="USDC" trail={bal.data ? <Money units={bal.data.usdc} /> : '…'} />
      <Row title="Network fee money" sub="SOL" trail={<Text className="font-sans-semibold text-lg text-ink">{bal.data ? (Number(bal.data.sol) / 1e9).toFixed(3) : '…'}</Text>} />
      <View className="px-5">
        <CoinGeckoNote />
      </View>

      <Band>Your account</Band>
      <Row title={<Text className="font-mono text-base text-ink">{shortAddr(address)}</Text>} sub="Paste this on the faucet pages" trail={<CopyButton text={address} />} />

      <View className="gap-3 px-5 pt-4">
        <Step n={1} icon="dollar" title="Network fee money" sub="Each payment costs a tiny fee in devnet SOL. Get 1 SOL in one tap, or use the faucet page if that is busy.">
          <Button title="Get 1 SOL now" busy={busy} onPress={airdrop} />
          {note ? <Text className="text-center font-sans text-sm text-muted">{note}</Text> : null}
          <Button kind="ghost" title="Open SOL faucet page" onPress={() => Linking.openURL(`https://faucet.solana.com/?cluster=devnet&walletAddress=${address}`)} />
        </Step>
        <Step n={2} icon="gift" title="Test dollars" sub="On the Circle faucet, pick USDC and Solana Devnet, then paste your account (Copy above).">
          <Button kind="soft" title="Open USDC faucet" onPress={() => Linking.openURL('https://faucet.circle.com')} />
        </Step>
      </View>
    </Screen>
  )
}
