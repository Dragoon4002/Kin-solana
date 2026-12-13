import { router, type Href } from 'expo-router'
import { Pressable, Text, View } from 'react-native'
import { IconTile, Screen, type IconName } from '../components/ui'

// Home's "Trade" card: every trading screen in one place (moved out of Explore).
const TILES: [Href, string, string, IconName][] = [
  ['/practice', 'Practice trading', 'Live prices, pretend money', 'sparkle'],
  ['/trade', 'Trade', 'Solana tokens, real money', 'dollar'],
  ['/spot', 'Spot', 'Buy and sell at market', 'money'],
  ['/swap', 'Swap', 'Any token to any token', 'payout'],
  ['/perps', 'Perps', 'Futures, funding, open interest', 'customize'],
]

export default function Trading() {
  return (
    <Screen back="/home" title="Trade">
      <View className="gap-3">
        {TILES.map(([href, title, sub, icon]) => (
          <Pressable
            key={title}
            accessibilityRole="button"
            onPress={() => router.push(href)}
            className="min-h-24 flex-row items-center gap-3 rounded-[24px] border border-line bg-surface p-4 active:scale-[0.97]"
          >
            <IconTile name={icon} />
            <View className="min-w-0 flex-1">
              <Text className="font-sans-semibold text-base text-ink">{title}</Text>
              <Text className="font-sans text-xs text-muted">{sub}</Text>
            </View>
          </Pressable>
        ))}
      </View>
    </Screen>
  )
}
