import { Pressable, Text } from 'react-native'
import { Avatar } from '../ui'

/** Person's Kinko + @name, tappable (web PersonPicker recents look). */
export function PersonBubble({ name, onPress }: { name: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`Send to @${name}`} className="w-16 items-center gap-1.5 active:scale-95">
      <Avatar name={name} size={52} />
      <Text numberOfLines={1} className="w-full text-center font-sans text-xs text-muted">
        @{name}
      </Text>
    </Pressable>
  )
}
