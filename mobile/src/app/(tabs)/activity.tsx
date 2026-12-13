import { router } from 'expo-router'
import { Pressable, Text } from 'react-native'
import { ActivityFeed } from '../../components/activity/ActivityFeed'
import { Screen } from '../../components/ui'

export default function Activity() {
  return (
    <Screen
      wide
      scroll={false}
      back="/home"
      title="Activity"
      action={
        <Pressable accessibilityRole="link" onPress={() => router.push('/requests')} className="h-11 justify-center rounded-full bg-surface-2 px-4 active:scale-95">
          <Text className="font-sans-semibold text-sm text-ink">Requests</Text>
        </Pressable>
      }
    >
      <ActivityFeed />
    </Screen>
  )
}
