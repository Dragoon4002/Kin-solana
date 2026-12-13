import { useState } from 'react'
import { Pressable, Text } from 'react-native'
import { MeButton } from '../../components/core/HeaderButtons'
import { PeopleBook } from '../../components/people/PeopleBook'
import { Screen } from '../../components/ui'

export default function People() {
  const [adding, setAdding] = useState(false)
  return (
    <Screen
      wide
      scroll={false}
      back="/home"
      title="People"
      action={
        <>
          {!adding ? (
            <Pressable onPress={() => setAdding(true)} accessibilityRole="button" className="h-11 justify-center rounded-full bg-brand-soft px-4 active:scale-95">
              <Text className="font-sans-semibold text-sm text-brand">+ Add</Text>
            </Pressable>
          ) : null}
          <MeButton />
        </>
      }
    >
      <PeopleBook adding={adding} setAdding={setAdding} />
    </Screen>
  )
}
