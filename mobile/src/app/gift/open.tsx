import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams, type Href } from 'expo-router'
import { GiftLinkSlip } from '../../components/gift/GiftLinkSlip'
import { GiftReveal } from '../../components/gift/GiftReveal'
import { useMe, useNow } from '../../components/programs/kit'
import { WEB_URL } from '../../lib/chain/chain'
import { nameOf } from '../../lib/chain/names'
import { same } from '../../lib/chain/programs'
import { openGift, parseGiftLink, readGiftLink } from '../../lib/links/giftLinks'
import { addContact, registerMe } from '../../lib/social/contacts'

// A gift link (/gift/open#<id>.<key>&m=…; expo-router gives the fragment as param '#'). Ready to open → GiftReveal:
// the box drops in, tap it → collect behind the pop → the note rises. Anything else → GiftLinkSlip.
// Whoever opens it first from the date keeps it. The key never leaves the device except in the one transaction.
export default function OpenGiftLink() {
  const { '#': hash = '' } = useLocalSearchParams<{ '#'?: string }>()
  const link = parseGiftLink(hash)
  const me = useMe()
  const now = useNow()
  // staleTime Infinity: once opened the record closes; the reveal must stay up until they leave.
  const q = useQuery({
    queryKey: ['giftLink', link?.id],
    queryFn: async () => {
      const g = await readGiftLink(link!.id)
      return { ...g, sender: await nameOf(g.from).catch(() => '') }
    },
    enabled: !!link,
    retry: false,
    staleTime: Infinity,
  })

  if (!link) return <GiftLinkSlip s={{ kind: 'incomplete' }} />
  if (q.isError) return <GiftLinkSlip s={{ kind: 'gone' }} />
  const info = q.data
  if (!info) return <GiftLinkSlip s={{ kind: 'loading' }} />

  const fromMe = same(info.from, me)
  const ready = !fromMe && now >= info.unlockAt && now < info.expiresAt
  if (!ready) return <GiftLinkSlip s={{ kind: 'gift', info, message: link.message, fromMe, url: `${WEB_URL}/gift/open#${hash}` }} />

  return (
    <GiftReveal
      amount={info.amount}
      sender={info.sender}
      msg={link.message}
      onLeave={() => router.replace('/home' as Href)}
      onOpen={async () => {
        await openGift(link.id, link.key) // connects the wallet first if needed
        void registerMe().catch(() => {})
        if (info.sender) void addContact({ address: info.from, name: info.sender }).catch(() => {})
      }}
    />
  )
}
