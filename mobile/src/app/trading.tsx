import { router, type Href } from 'expo-router'
import { Pressable, Text, View } from 'react-native'
import { IconTile, Screen, type IconName } from '../components/ui'

// Home's "Trade" card: practice trading only — live CoinGecko prices, pretend money, nothing leaves the wallet.
// Real-money screens (trade, spot, perps orders) are off the hub; Swap stays on Home.
const TILES: [Href, string, string, IconName][] = [
  ['/practice', 'Practice spot', 'Buy and sell coins at live prices', 'sparkle'],
  ['/perps', 'Practice perps', 'Go long or short with leverage', 'customize'],
  ['/whatif', 'What if', 'What your money would be worth now', 'schedule'],
  ['/quiz', 'Money quiz', 'Five questions a day, win practice cash', 'education'],
]

export default function Trading() {
  return (
    <Screen back="/home" title="Practice trading">
      <View className="gap-3">
        <Text className="font-sans text-sm text-muted">$10,000 of pretend money on live prices. Learn how trading works without paying anything from your wallet.</Text>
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
