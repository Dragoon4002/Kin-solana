import { useQuery } from '@tanstack/react-query'
import { router, type Href } from 'expo-router'
import { Pressable, Text, View } from 'react-native'
import { IconTile, Screen, type IconName } from '../../components/ui'
import { useAccount } from '../../lib/chain/account'
import { listRequests } from '../../lib/social/contacts'

type Tile = { title: string; sub: string; icon: IconName }
// Web Explore tiles, only those with a mobile screen. Web-only (bills, split, invoices, KinScore, invite) are
// left out until mobile has them. Rate alerts, trading pages and Your money are mobile-only.
const TILES: Record<string, Tile> = {
  '/requests': { title: 'Requests', sub: "See what's waiting", icon: 'request' },
  '/jars': { title: 'Savings jars', sub: 'Save for a goal', icon: 'jars' },
  '/allowance': { title: 'Live allowance', sub: 'Grows every second', icon: 'allowance' },
  '/rates': { title: 'Rate alerts', sub: 'Know when your money goes further', icon: 'bell' },
  '/circle': { title: 'Circles', sub: 'Save together, take turns', icon: 'circle' },
  '/money': { title: 'Your money', sub: 'Everything in one place', icon: 'money' },
  '/pot': { title: 'Family pot', sub: 'Everyone chips in', icon: 'pot' },
  '/autopay': { title: 'Autopay', sub: 'Pay every month, hands-free', icon: 'schedule' },
  '/gift': { title: 'Gifts', sub: 'Wrap money with a note', icon: 'gift' },
  '/chores': { title: 'Chores', sub: 'Earned when it is done', icon: 'chores' },
  '/messages': { title: 'Messages', sub: 'Chat with your people', icon: 'chat' },
  '/trips': { title: 'Trips', sub: 'Who paid what, settle up', icon: 'trip' },
  '/birthdays': { title: 'Birthdays', sub: 'Remind me, gift together', icon: 'gift' },
  '/packet': { title: 'Red packets', sub: 'Festival money for the group', icon: 'gift' },
  '/practice': { title: 'Practice trading', sub: 'Live prices, pretend money', icon: 'sparkle' },
  '/trade': { title: 'Trade', sub: 'Solana tokens, real money', icon: 'dollar' },
  '/spot': { title: 'Spot', sub: 'Buy and sell at market', icon: 'money' },
  '/swap': { title: 'Swap', sub: 'Any token to any token', icon: 'payout' },
  '/perps': { title: 'Perps', sub: 'Futures, funding, open interest', icon: 'customize' },
}

// Each row: one href = wide card, two = half cards side by side.
const SECTIONS: string[][][] = [[['/requests', '/messages']], [['/jars', '/allowance'], ['/rates']], [['/money']], [['/circle', '/pot'], ['/autopay', '/gift'], ['/chores', '/trips'], ['/birthdays', '/packet']], [['/practice', '/trade'], ['/spot', '/swap'], ['/perps']]]

export default function Explore() {
  const { profile, canRead } = useAccount()
  // Only with a read session: the count must never prompt the wallet on its own.
  const q = useQuery({ queryKey: ['requests', profile?.address], queryFn: listRequests, enabled: canRead })
  const waiting = q.data?.incoming.filter((r) => r.status === 'open').length ?? 0

  function card(href: string, wide: boolean) {
    const t = TILES[href]
    return (
      <Pressable
        key={href}
        accessibilityRole="button"
        onPress={() => router.push(href as Href)}
        className={`flex-1 gap-3 rounded-[24px] border border-line bg-surface p-4 active:scale-[0.97] ${wide ? 'min-h-24 flex-row items-center' : 'min-h-28 justify-between'}`}
      >
        <IconTile name={t.icon} />
        <View className={`min-w-0 ${wide ? 'flex-1' : ''}`}>
          <Text className="font-sans-semibold text-base text-ink">{t.title}</Text>
          <Text className="font-sans text-xs text-muted">{t.sub}</Text>
        </View>
        {href === '/requests' && waiting > 0 ? (
          <View accessibilityLabel={`${waiting} waiting for you`} className="h-8 min-w-8 items-center justify-center rounded-full bg-brand px-2">
            <Text className="font-sans-bold text-sm text-brand-ink">{waiting}</Text>
          </View>
        ) : null}
      </Pressable>
    )
  }

  return (
    <Screen back="/home" title="Explore">
      <Text className="font-display text-4xl leading-tight text-ink">Money that behaves.</Text>
      <View className="gap-6">
        {SECTIONS.map((rows, i) => (
          <View key={i} className="gap-3">
            {rows.map((r) => (
              <View key={r[0]} className="flex-row gap-3">
                {r.map((h) => card(h, r.length === 1))}
              </View>
            ))}
          </View>
        ))}
      </View>
    </Screen>
  )
}
