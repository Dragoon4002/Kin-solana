import { router, type Href } from 'expo-router'
import { Pressable, Text, View } from 'react-native'
import { IconTile, Screen, type IconName } from '../../components/ui'

type Tile = { title: string; sub: string; icon: IconName }
// Web Explore tiles, only those with a mobile screen. Web-only (bills, split, invoices, KinScore, invite) are
// left out until mobile has them. Requests → Messages, Messages → People, Rate alerts → Notifications, Your money → balance (/tokens); trading → Home's Trade card.
const TILES: Record<string, Tile> = {
  '/insights': { title: 'Money in & out', sub: 'Income, spending, budget', icon: 'spends' },
  '/jars': { title: 'Savings jars', sub: 'Save for a goal', icon: 'jars' },
  '/allowance': { title: 'Live allowance', sub: 'Grows every second', icon: 'allowance' },
  '/circle': { title: 'Circles', sub: 'Save together, take turns', icon: 'circle' },
  '/pot': { title: 'Family pot', sub: 'Everyone chips in', icon: 'pot' },
  '/autopay': { title: 'Autopay', sub: 'Pay every month, hands-free', icon: 'schedule' },
  '/gift': { title: 'Gifts', sub: 'Wrap money with a note', icon: 'gift' },
  '/chores': { title: 'Chores', sub: 'Earned when it is done', icon: 'chores' },
  '/trips': { title: 'Trips', sub: 'Who paid what, settle up', icon: 'trip' },
  '/birthdays': { title: 'Birthdays', sub: 'Remind me, gift together', icon: 'gift' },
  '/packet': { title: 'Red packets', sub: 'Festival money for the group', icon: 'gift' },
}

// Each row: one href = wide card, two = half cards side by side.
const SECTIONS: string[][][] = [[['/insights'], ['/jars', '/allowance']], [['/circle', '/pot'], ['/autopay', '/gift'], ['/chores', '/trips'], ['/birthdays', '/packet']]]

export default function Explore() {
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
