import { Redirect, router, useLocalSearchParams } from 'expo-router'
import { Text } from 'react-native'
import { Button, Card, Screen } from '../../components/ui'
import { parseCircleLink } from '../../lib/links/circleLinks'

// Invite link (web /circle/join#<id>, kin://circle/join#<id>, scan): expo-router hands the fragment over as param '#'.
// The invite itself lives on /circle/[id] (non-members see it there).
export default function JoinCircleLink() {
  const hash = useLocalSearchParams<{ '#'?: string }>()['#']
  const id = hash ? parseCircleLink(hash) : null
  if (id) return <Redirect href={`/circle/${id}`} />
  return (
    <Screen title="Savings circle" back="/circle" footer={<Button title="Open Kin" kind="ghost" onPress={() => router.replace('/home')} />}>
      <Card>
        <Text className="font-sans text-base text-ink">This invite link looks incomplete. Ask your friend to share it again.</Text>
      </Card>
    </Screen>
  )
}
