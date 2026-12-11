import { router, type Href } from 'expo-router'
import { Pressable, Text, View } from 'react-native'
import type { Item } from '../../lib/chain/activity'
import { formatMoney } from '../../lib/chain/money'
import { categoryOf } from '../../lib/ui/categories'
import { Ico } from '../Ico'
import { Dash } from '../receipt/Slip'
import { funBg } from '../ui'

const INK = '#24201b'

/** Recent payment as a mini ticket stub (web Activity Moment): paper, coloured band = the person. */
export function Moment({ item }: { item: Item }) {
  const out = item.dir === 'out'
  const money = formatMoney(item.amount)
  return (
    <Pressable
      onPress={() => router.push(`/details/${item.hash}` as Href)}
      accessibilityRole="button"
      accessibilityLabel={`${out ? 'Paid' : 'Got'} ${money} ${out ? 'to' : 'from'} ${item.who}, ${item.when}. Open receipt`}
      className="w-36 active:scale-[0.97]"
      style={{ elevation: 4, shadowColor: '#000', shadowOpacity: 0.22, shadowRadius: 8, shadowOffset: { width: 0, height: 6 } }}
    >
      <View className="h-44 rounded-sm bg-paper px-3 pb-4">
        <View className={`-mx-3 mb-3 h-2 rounded-t-sm ${funBg(item.who)}`} />
        <View className="flex-row items-center justify-between">
          <Ico name={out ? categoryOf(item.hash).icon : 'request'} size={22} color={INK} />
          <Text className="font-mono text-[11px] font-bold tracking-[0.18em] text-paper-muted">{out ? 'PAID' : 'GOT'}</Text>
        </View>
        <Text numberOfLines={1} adjustsFontSizeToFit className="mt-auto font-sans-bold text-2xl text-paper-ink" style={{ fontVariant: ['tabular-nums'] }}>{money}</Text>
        <View className="my-2"><Dash /></View>
        <Text numberOfLines={1} className="font-mono text-xs font-bold text-paper-ink">{out ? 'TO' : 'FROM'} {item.who}</Text>
        <Text numberOfLines={1} className="font-mono text-[10px] uppercase tracking-wider text-paper-muted">{item.when}</Text>
      </View>
    </Pressable>
  )
}
