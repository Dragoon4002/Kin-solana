import { Text, View } from 'react-native'
import type { Item } from '../../lib/chain/activity'
import { formatMoney } from '../../lib/chain/money'
import { categoryOf, hasCategory } from '../../lib/ui/categories'
import { Ico } from '../Ico'
import { Avatar, Row } from '../ui'

/** Full-bleed payment row (use inside <Screen wide>). Taps through to the payment details. */
export function ActivityRow({ item }: { item: Item }) {
  const inbound = item.dir === 'in'
  const cat = !inbound && hasCategory(item.hash) ? categoryOf(item.hash) : null
  return (
    <Row
      href={`/details/${item.hash}`}
      icon={<Avatar name={item.who} size={44} />}
      title={item.who}
      sub={
        <View className="flex-row items-center gap-1">
          <Text numberOfLines={1} className="font-sans text-sm text-muted">
            {inbound ? 'Received' : 'Sent'} · {item.when}
            {cat ? ' · ' : ''}
          </Text>
          {cat ? (
            <>
              <Ico name={cat.icon} size={14} className="text-muted" />
              <Text className="font-sans text-sm text-muted">{cat.label}</Text>
            </>
          ) : null}
        </View>
      }
      trail={
        <Text className={`font-display text-xl ${inbound ? 'text-good' : 'text-ink'}`} style={{ fontVariant: ['tabular-nums'] }}>
          {inbound ? '+' : '−'}
          {formatMoney(item.amount)}
        </Text>
      }
    />
  )
}
