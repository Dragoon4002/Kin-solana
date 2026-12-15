import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams, type Href } from 'expo-router'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { EmptyState, ListScreen, Loading, Pad } from '../../components/programs/kit'
import { PersonPicker, type Person } from '../../components/people/PersonPicker'
import { Avatar, Button, ErrorText, Field, Ico, IconTile, Row, Screen } from '../../components/ui'
import { useAccount } from '../../lib/chain/account'
import { humanError } from '../../lib/chain/errors'
import { formatMoney } from '../../lib/chain/money'
import { createTrip, listTrips } from '../../lib/social/trips'

// Web app/src/app/trips/page.tsx: group trips, who paid what, settle up at the end.

export default function Trips() {
  const { profile, canRead } = useAccount()
  const { label } = useLocalSearchParams<{ label?: string }>() // voice pre-fill
  const [creating, setCreating] = useState(!!label)
  // Only with a read session: loading must never open the wallet on its own.
  const q = useQuery({ queryKey: ['trips', profile?.address], queryFn: listTrips, enabled: canRead })

  if (creating) return <NewTrip label={label} onClose={() => setCreating(false)} />

  return (
    <ListScreen title="Trips" back="/explore" refreshing={q.isRefetching} onRefresh={() => void q.refetch()} footer={<Button title="New trip" onPress={() => setCreating(true)} />}>
      <Pad>
        <ErrorText>{q.error ? "We couldn't load your trips. Try again soon." : null}</ErrorText>
        {q.isLoading ? <Loading /> : null}
        {q.data?.length === 0 ? <EmptyState icon="trip" title="No trips yet" sub="Add everyone once, log costs as you go, settle up at the end." /> : null}
      </Pad>
      <View>
        {q.data?.map((t) => {
          const net = BigInt(t.net)
          return (
            <Row
              key={t.id}
              href={`/trips/${t.id}`}
              icon={<IconTile name="trip" />}
              title={t.name}
              sub={`${t.members.length} people`}
              trail={
                <Text className={`text-right font-sans-semibold text-sm ${net > 0n ? 'text-good' : net < 0n ? 'text-bad' : 'text-muted'}`}>
                  {net > 0n ? `You're owed\n${formatMoney(net)}` : net < 0n ? `You owe\n${formatMoney(-net)}` : 'All settled'}
                </Text>
              }
            />
          )
        })}
      </View>
    </ListScreen>
  )
}

function NewTrip({ label, onClose }: { label?: string; onClose: () => void }) {
  const [name, setName] = useState(label ?? '')
  const [people, setPeople] = useState<Person[]>([])
  const [pickerKey, setPickerKey] = useState(0)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  function add(p: Person | null) {
    if (!p?.name) return // trips need a Kin @name
    setPeople((ps) => (ps.some((x) => x.address === p.address) || ps.length >= 19 ? ps : [...ps, p]))
    setPickerKey((k) => k + 1) // fresh picker for the next person
  }

  async function create() {
    setBusy(true)
    setErr('')
    try {
      const { id } = await createTrip(name.trim(), people.map((p) => p.address))
      router.replace(`/trips/${id}` as Href)
    } catch (e) {
      setErr(humanError(e))
      setBusy(false)
    }
  }

  return (
    <Screen
      title="New trip"
      action={
        <Pressable onPress={onClose} disabled={busy} accessibilityRole="button" className="h-11 justify-center px-2">
          <Text className="font-sans text-base text-muted">Cancel</Text>
        </Pressable>
      }
      footer={<Button title={people.length ? `Start trip with ${people.length + 1}` : 'Start trip'} onPress={create} busy={busy} disabled={!name.trim()} />}
    >
      <Field label="Trip name" placeholder="Goa with the gang" maxLength={60} value={name} onChangeText={setName} />
      <PersonPicker key={pickerKey} label="Who's coming?" onPick={add} exclude={new Set(people.map((p) => p.name))} />
      {people.length ? (
        <View className="flex-row flex-wrap gap-2" accessibilityLabel="Coming along">
          {people.map((p) => (
            <Pressable
              key={p.address}
              accessibilityRole="button"
              accessibilityLabel={`Remove @${p.name}`}
              onPress={() => setPeople((ps) => ps.filter((x) => x.address !== p.address))}
              className="h-11 flex-row items-center gap-2 rounded-full bg-brand-soft pl-1.5 pr-3 active:scale-95"
            >
              <Avatar name={p.name} size={32} />
              <Text className="font-sans-medium text-sm text-brand">@{p.name}</Text>
              <Ico name="close" size={16} className="text-brand" />
            </Pressable>
          ))}
        </View>
      ) : null}
      <ErrorText>{err}</ErrorText>
    </Screen>
  )
}
