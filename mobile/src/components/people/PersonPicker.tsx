import { useEffect, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { useAccount } from '../../lib/chain/account'
import { toAddress, type Address } from '../../lib/chain/chain'
import { resolveName } from '../../lib/chain/names'
import { loadNameTrie, recentPeople } from '../../lib/social/contacts'
import type { Trie } from '../../lib/social/trie'
import { Avatar, Field, Ico } from '../ui'

export type Person = { address: Address; name: string } // name '' = not on Kin (pasted account)

/**
 * Pick a recipient (web components/social/PersonPicker.tsx). Calls onPick with a resolved Person, or null when cleared.
 * Recent people as a one-tap avatar row; "Add new" opens the @name field with autocomplete.
 * `recents={false}` = field only; `exclude` (@names or accounts) hides people already chosen; `initial` = @name to look up on open (voice pre-fill).
 */
export function PersonPicker({ label = 'To', onPick, recents: showRecents = true, exclude, initial }: {
  label?: string
  onPick: (p: Person | null) => void
  recents?: boolean
  exclude?: Set<string>
  initial?: string
}) {
  const { canRead, profile } = useAccount()
  const [q, setQ] = useState(initial ?? '')
  const [found, setFound] = useState<Person | null>(null)
  const [miss, setMiss] = useState(false)
  const [self, setSelf] = useState(false)
  const [allRecents, setRecents] = useState<Person[]>([])
  const [typing, setTyping] = useState(!!initial)
  const [trie, setTrie] = useState<Trie | null>(null)

  // Only with a read session: loading people must never open the wallet on its own.
  useEffect(() => {
    if (canRead && showRecents) recentPeople().then(setRecents, () => setRecents([]))
  }, [canRead, showRecents])

  function pick(p: Person) {
    if (p.address === profile?.address) return setSelf(true) // can't pick yourself
    setSelf(false)
    setMiss(false)
    setFound(p)
    onPick(p)
  }

  async function lookup(v: string) {
    setQ(v)
    setMiss(false)
    setSelf(false)
    setFound(null)
    onPick(null)
    const pasted = toAddress(v.trim()) // account from another app: pay it directly (send screen warns)
    if (pasted) return pick({ address: pasted, name: '' })
    const h = v.trim().replace(/^@/, '').toLowerCase()
    if (h.length < 3) return
    const a = await resolveName(h).catch(() => null)
    if (a) pick({ address: a, name: h })
    else setMiss(true)
  }

  useEffect(() => {
    const h = initial?.replace(/^@/, '').toLowerCase()
    if (h) resolveName(h).then((a) => (a ? pick({ address: a, name: h }) : setMiss(true)), () => setMiss(true))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- once, on open

  const recents = exclude ? allRecents.filter((p) => !exclude.has(p.name) && !exclude.has(p.address)) : allRecents
  const showField = typing || recents.length === 0

  // Autocomplete: prefix tree of all Kin names, loaded once when the field opens.
  useEffect(() => {
    if (showField) loadNameTrie().then(setTrie, () => setTrie(null))
  }, [showField])
  const prefix = q.trim().replace(/^@/, '').toLowerCase()
  const suggestions = prefix && !found ? (trie?.suggest(prefix, 6) ?? []).filter((n) => n !== profile?.name && n !== prefix && !exclude?.has(n)).slice(0, 5) : []

  return (
    <View className="min-w-0 gap-3">
      <Text className="font-sans-medium text-sm text-muted">{label}</Text>
      {recents.length > 0 ? (
        <View className="flex-row flex-wrap gap-x-4 gap-y-3" accessibilityLabel="Recent people">
          <Pressable onPress={() => setTyping((t) => !t)} accessibilityRole="button" accessibilityState={{ selected: typing }} className="w-14 items-center gap-1.5 active:scale-95">
            <View className={`size-14 items-center justify-center rounded-full border border-dashed ${typing ? 'border-brand' : 'border-line'}`}>
              <Text className={`font-sans text-2xl ${typing ? 'text-brand' : 'text-ink'}`}>+</Text>
            </View>
            <Text className="font-sans text-xs text-muted">Add new</Text>
          </Pressable>
          {recents.map((p) => {
            const on = found?.address === p.address
            return (
              <Pressable key={p.address} onPress={() => (setTyping(false), setQ(''), pick(p))} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`@${p.name}`} className="w-14 items-center gap-1.5 active:scale-95">
                <View className={`rounded-full border-2 p-0.5 ${on ? 'border-brand' : 'border-transparent'}`}>
                  <Avatar name={p.name} size={48} />
                </View>
                <Text numberOfLines={1} className={`w-full text-center text-xs ${on ? 'font-sans-semibold text-ink' : 'font-sans text-muted'}`}>@{p.name}</Text>
              </Pressable>
            )
          })}
        </View>
      ) : null}
      {showField ? (
        <View className="gap-1.5">
          <Field placeholder="@name" autoCapitalize="none" autoCorrect={false} autoFocus={(typing && !initial) || !showRecents} value={q} onChangeText={lookup} accessibilityLabel="Kin name" />
          {suggestions.length > 0 ? (
            <View className="overflow-hidden rounded-2xl border border-line bg-surface" accessibilityLabel="Suggestions">
              {suggestions.map((n) => (
                <Pressable key={n} onPress={() => lookup(n)} accessibilityRole="button" className="min-h-12 flex-row items-center gap-3 px-3 active:bg-surface-2">
                  <Avatar name={n} size={32} />
                  <Text className="font-sans-semibold text-base text-ink">
                    @{n.slice(0, prefix.length)}
                    <Text className="text-muted">{n.slice(prefix.length)}</Text>
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {self ? <Text className="font-sans text-xs text-muted">That&apos;s you. Pick someone else.</Text> : null}
          {miss && !suggestions.length ? <Text className="font-sans text-xs text-muted">No one on Kin with that name yet.</Text> : null}
          {found && q ? (
            <View className="flex-row items-center gap-3 rounded-2xl bg-good-soft px-3 py-2">
              <Avatar name={found.name} size={28} plain={!found.name} />
              <Text className="flex-1 font-sans-semibold text-sm text-ink">{found.name ? `@${found.name}` : 'Account from another app'}</Text>
              <Ico name="check" className="text-good" />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  )
}
