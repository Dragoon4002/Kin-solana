import { Redirect, router, useLocalSearchParams } from 'expo-router'
import { Button, Card, Screen } from '../../components/ui'
import { parsePotLink } from '../../lib/links/potLinks'

// Pot link (web /pot/join#<id>, kin://pot/join#<id>, scan): expo-router hands the fragment over as param '#'.
// Nothing to join onchain — anyone can chip in — so it just opens the pot.
export default function JoinPotLink() {
  const hash = useLocalSearchParams<{ '#'?: string }>()['#']
  const id = hash ? parsePotLink(hash) : null
  if (id) return <Redirect href={`/pot/${id}`} />
  return (
    <Screen title="Family pot" back="/pot" footer={<Button title="Open Kin" kind="ghost" onPress={() => router.replace('/home')} />}>
      <Card>This link looks incomplete. Ask for it to be shared again.</Card>
    </Screen>
  )
}
