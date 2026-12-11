import { router } from 'expo-router'
import { Pressable } from 'react-native'
import { useAccount } from '../../lib/chain/account'
import { Avatar } from '../ui'

// Web components/core/HeaderButtons.tsx. ponytail: Bell/Messages buttons skipped (no /inbox, /messages on mobile yet).

/** Top-right avatar → Me (settings). */
export function MeButton() {
  const name = useAccount().profile?.name
  return (
    <Pressable onPress={() => router.push('/me')} accessibilityRole="button" accessibilityLabel="Me and settings" className="size-11 items-center justify-center rounded-full active:scale-95">
      <Avatar name={name} size={40} />
    </Pressable>
  )
}
