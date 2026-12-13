import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams, type Href } from 'expo-router'
import { useState } from 'react'
import { Text } from 'react-native'
import { ClaimList, EnvText, Envelope } from '../../components/packet/Packet'
import { Loading, useAction, useMe, useNow } from '../../components/programs/kit'
import { Button, CoinGeckoNote, Delivered, ErrorText, Screen } from '../../components/ui'
import { formatMoney } from '../../lib/chain/money'
import { same } from '../../lib/chain/programs'
import { claimPacket, packetClaims, parsePacketLink, readPacket } from '../../lib/links/packetLinks'
import { useRates } from '../../lib/rates'

// Red packet link (/packet/open#<id>.<key>&t=<theme>; expo-router gives the fragment as param '#').
// Tap the envelope → the wallet signs with the link key → this wallet gets the next share (one per wallet).
export default function OpenPacket() {
  const { '#': hash = '' } = useLocalSearchParams<{ '#'?: string }>()
  const link = parsePacketLink(hash)
  const me = useMe()
  const now = useNow()
  useRates()
  const [got, setGot] = useState<bigint | null>(null)
  const { busy, error, run } = useAction()
  const q = useQuery({
    queryKey: ['packetOpen', link?.id],
    queryFn: async () => {
      const [p, claims] = await Promise.all([readPacket(link!.id), packetClaims(link!.id)])
      return { p, claims }
    },
    enabled: !!link,
  })
  const home = <Button title="Go to Kin" kind="ghost" onPress={() => router.replace('/home' as Href)} />

  if (!link)
    return (
      <Screen title="Red packet" footer={home}>
        <Text className="font-sans text-base text-ink">This link looks incomplete. Ask for it to be shared again.</Text>
      </Screen>
    )
  const theme = link.theme
  if (q.isError)
    return (
      <Screen title="Red packet" footer={<Button title="Try again" onPress={() => void q.refetch()} />}>
        <Text className="font-sans text-base text-ink">{"Couldn't load this red packet. Check your connection."}</Text>
      </Screen>
    )
  if (!q.data) return <Screen title="Red packet"><Loading /></Screen>

  const { p, claims } = q.data
  const random = p?.random ?? new Set(claims.map((c) => c.amount)).size > 1
  const list = <ClaimList claims={claims} shares={p?.shares} random={random} me={me} />
  const mine = got ?? claims.find((c) => same(c.claimer, me))?.amount

  if (mine !== undefined)
    return (
      <Screen footer={home}>
        <Delivered title={formatMoney(mine)} subtitle={got !== null ? 'Your share is in your balance.' : 'You already opened this one. Your share is in your balance.'}>
          <CoinGeckoNote />
        </Delivered>
        {list}
      </Screen>
    )

  let note = ''
  if (!p) note = claims.length ? 'Every share has been opened.' : 'This red packet is no longer available.'
  else if (same(p.creator, me)) note = `Your red packet: ${p.claimed} of ${p.shares} opened. Share the link with your group.`
  else if (now >= p.expiresAt) note = 'This red packet has expired. Unopened shares go back to the sender.'

  return (
    <Screen title="Red packet" footer={note ? home : <Button busy={busy} onPress={() => void run(async () => {
      setGot(await claimPacket(link.id, link.key)) // asks the wallet to connect first if needed
      void q.refetch()
    })}>Open it</Button>}>
      <Envelope theme={theme}>
        <EnvText theme={theme}>{note || (p ? `${p.shares - p.claimed} of ${p.shares} shares left` : '')}</EnvText>
      </Envelope>
      <ErrorText>{error}</ErrorText>
      {list}
    </Screen>
  )
}
