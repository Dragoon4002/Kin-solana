import { router, type Href } from 'expo-router'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { type Animated, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native'
import { useCSSVariable } from 'uniwind'
import { PersonPicker, type Person } from './PersonPicker'
import { Reveal } from '../home/HomeDrawer'
import { Avatar, Band, Button, Card, ErrorText, Field, Ico, IconTile, Row } from '../ui'
import { unlock, useAccount } from '../../lib/chain/account'
import { humanError } from '../../lib/chain/errors'
import { formatMoney } from '../../lib/chain/money'
import { useRates } from '../../lib/rates'
import { addContact, cachedContacts, listContacts, loadNameTrie, type Phonebook } from '../../lib/social/contacts'
import type { Trie } from '../../lib/social/trie'

// Web app/src/app/(tabs)/contacts (body): your people, recents, people you may know. Tap a row → their chat (Send/Request live there).

/**
 * Your people: search, add, recents, suggestions. Used by /contacts and Home's drawer.
 * Drawer: `compact` (closed) = avatar grid of your people + recents; `reveal` = sheet progress, grows Messages/search in.
 */
export function PeopleBook(props: { adding?: boolean; setAdding?: (v: boolean) => void; compact?: boolean; reveal?: Animated.Value }) {
  const compact = !!props.compact
  // /contacts drives "+ Add" from its header; Home's drawer has no header slot, so the book keeps its own and shows the button inline.
  const [ownAdding, setOwnAdding] = useState(false)
  const inline = !props.setAdding
  const adding = props.adding ?? ownAdding
  const setAdding = props.setAdding ?? setOwnAdding
  const { canRead, profile } = useAccount()
  const [book, setBook] = useState<Phonebook | null>(cachedContacts) // last phonebook on this device, shown until fresh
  const [err, setErr] = useState('')
  const [person, setPerson] = useState<Person | null>(null)
  const [label, setLabel] = useState('')
  const [busy, setBusy] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [q, setQ] = useState('')
  const [trie, setTrie] = useState<Trie | null>(null)
  const brand = String(useCSSVariable('--color-brand'))
  useRates() // recents show money sent in local currency

  // ponytail: listContacts caches 30 s, so a pull within that returns the same book.
  const load = useCallback(() => listContacts().then(setBook, (e) => setErr(humanError(e))), [])
  useEffect(() => {
    if (canRead) void load()
  }, [canRead, load, profile?.address])

  async function save(p: Person, nick: string) {
    setErr('')
    const prev = book
    // Optimistic: show them in "Your people" right away.
    setBook(
      book && {
        ...book,
        contacts: [...book.contacts.filter((c) => c.address !== p.address), { ...p, label: nick }],
        suggested: book.suggested.filter((s) => s.address !== p.address),
      },
    )
    try {
      await addContact(p, nick)
      return true
    } catch (e) {
      setBook(prev)
      setErr(humanError(e))
      return false
    }
  }

  function close() {
    setAdding(false)
    setPerson(null)
    setLabel('')
  }

  async function submit() {
    setBusy(true)
    setErr('')
    if (person && (await save(person, label.trim()))) close()
    setBusy(false)
  }

  const known = new Set(book?.contacts.map((c) => c.address))
  const savedNames = new Set(book?.contacts.map((c) => c.name))
  const recents = book?.recents.filter((r) => r.name && !known.has(r.address)) ?? []
  const empty = book && !book.contacts.length && !recents.length && !book.suggested.length

  // Search: your people by nickname/@name, then anyone on Kin by @name prefix (name tree loaded on first keystroke).
  const term = q.trim().replace(/^@/, '').toLowerCase()
  useEffect(() => {
    if (term && !trie) loadNameTrie().then(setTrie, () => {})
  }, [term, trie])
  const mine = term
    ? (book?.contacts ?? []).filter((c) => c.name && (c.name.includes(term) || c.label.toLowerCase().includes(term)))
    : []
  const others = term
    ? (trie?.suggest(term, 8) ?? []).filter((n) => n !== profile?.name && !mine.some((c) => c.name === n))
    : []

  return (
    <>
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-4 pb-8"
        keyboardShouldPersistTaps="handled"
        refreshControl={
          compact ? undefined : (
          <RefreshControl
            refreshing={refreshing}
            tintColor={brand}
            colors={[brand]}
            onRefresh={() => (setRefreshing(true), load().finally(() => setRefreshing(false)))}
          />
          )
        }
      >
        <Reveal p={props.reveal}>
        <View className="gap-4">
        {canRead ? (
          <View className="flex-row items-center gap-2 px-5">
            <View className="flex-1">
              <Field
                placeholder="Search @name"
                autoCapitalize="none"
                autoCorrect={false}
                value={q}
                onChangeText={setQ}
                accessibilityLabel="Search people"
                returnKeyType="search"
              />
            </View>
            {inline && !adding ? (
              <Pressable
                onPress={() => setAdding(true)}
                accessibilityRole="button"
                className="h-11 justify-center rounded-full bg-brand-soft px-4 active:scale-95"
              >
                <Text className="font-sans-semibold text-sm text-brand">+ Add</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        </View>
        </Reveal>

        {term ? (
          <Section title="Search">
            {mine.map((c) => {
              const title = c.label || `@${c.name}`
              return (
                <PersonRow
                  key={c.address}
                  name={c.name}
                  title={title}
                  sub={c.label ? `@${c.name}` : undefined}
                />
              )
            })}
            {others.map((n) => (
              <PersonRow key={n} name={n} title={`@${n}`} />
            ))}
            {!mine.length && !others.length ? (
              <Text className="px-5 py-3 font-sans text-sm text-muted">
                {trie ? 'No one on Kin with that name yet.' : 'Searching…'}
              </Text>
            ) : null}
          </Section>
        ) : null}

        {!canRead ? (
          <View className="px-5">
            <Card className="items-center gap-3">
              <Text className="font-sans-semibold text-base text-ink">Your people are private</Text>
              <Text className="font-sans text-sm text-muted">Unlock Kin to see them.</Text>
              <Button onPress={() => unlock().catch((e) => setErr(humanError(e)))}>Show my people</Button>
            </Card>
          </View>
        ) : null}

        {adding ? (
          <View className="px-5">
            <Card className="gap-4">
              {/* ponytail: phone-number add removed (SMS verification not free). */}
              <PersonPicker label="Who?" onPick={setPerson} recents={false} exclude={savedNames} />
              <Field
                label="What do you call them?"
                hint="Only you see this."
                placeholder="Mum, Ravi, Landlord…"
                maxLength={40}
                value={label}
                onChangeText={setLabel}
              />
              <View className="flex-row gap-3">
                <View className="flex-1">
                  <Button kind="ghost" onPress={close}>
                    Cancel
                  </Button>
                </View>
                <View className="flex-1">
                  <Button onPress={submit} disabled={!person} busy={busy}>
                    Save
                  </Button>
                </View>
              </View>
            </Card>
          </View>
        ) : null}

        {err ? (
          <View className="px-5">
            <ErrorText>{err}</ErrorText>
          </View>
        ) : null}

        {!book && !err && canRead ? <SkeletonRows /> : null}

        {!term && empty && !adding ? (
          <View className="items-center gap-2 px-5 pt-16">
            <IconTile name="people" />
            <Text className="font-sans-semibold text-base text-ink">No one here yet</Text>
            <Text className="text-center font-sans text-sm text-muted">Add the people you send money to.</Text>
          </View>
        ) : null}

        {/* Same View per person open or closed, so the drawer's layout flip moves each one from grid cell to row. */}
        {!term && (book?.contacts.length || (compact && recents.length)) ? (
          <View>
            {compact ? null : <Band>Your people</Band>}
            <View className={compact ? 'flex-row flex-wrap px-3 py-1' : 'py-1'}>
              {[
                ...(book?.contacts ?? []).map((c) => ({ address: c.address, name: c.name, title: c.label || `@${c.name}`, sub: c.label && c.name ? `@${c.name}` : undefined })),
                ...(compact ? recents.map((r) => ({ address: r.address, name: r.name, title: `@${r.name}`, sub: undefined })) : []),
              ].map((c) => (
                <View key={c.address} className={compact ? 'w-1/4' : 'w-full'}>
                  {compact ? <Bubble name={c.name} title={c.title} /> : <PersonRow name={c.name} title={c.title} sub={c.sub} />}
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {!term && !compact && recents.length > 0 ? (
          <Section title="Recent">
            {recents.map((r) => (
              <PersonRow
                key={r.address}
                name={r.name}
                title={`@${r.name}`}
                sub={`You've sent ${formatMoney(BigInt(r.total))}`}
              />
            ))}
          </Section>
        ) : null}

        {!term && !compact && book?.suggested.length ? (
          <Section title="People you may know">
            {book.suggested.map((s) => (
              <PersonRow
                key={s.address}
                name={s.name}
                title={`@${s.name}`}
                sub={`${s.mutual} ${s.mutual === 1 ? 'friend' : 'friends'} in common`}
                action={
                  <Pressable
                    onPress={() => save(s, '')}
                    accessibilityRole="button"
                    accessibilityLabel={`Add @${s.name}`}
                    className="h-11 justify-center rounded-full bg-brand-soft px-4 active:scale-95"
                  >
                    <Text className="font-sans-semibold text-sm text-brand">Add</Text>
                  </Pressable>
                }
              />
            ))}
          </Section>
        ) : null}
      </ScrollView>

    </>
  )
}

/** Full-bleed person row → their chat, optional trailing action, then a message button (web social/bits PersonRow). */
function PersonRow({
  name,
  title,
  sub,
  action,
}: {
  name: string
  title: string
  sub?: string
  action?: ReactNode
}) {
  const chat = name ? () => router.push(`/messages/${name}` as Href) : undefined
  return (
    <View className="flex-row items-center gap-2 pr-5">
      <View className="min-w-0 flex-1">
        <Row icon={<Avatar name={name} />} title={title} sub={sub} onPress={chat} />
      </View>
      {action}
      {chat ? (
        <Pressable
          onPress={chat}
          accessibilityRole="button"
          accessibilityLabel={`Message @${name}`}
          className="size-11 items-center justify-center rounded-full bg-brand-soft active:scale-95"
        >
          <Ico name="chat" size={20} className="text-brand" />
        </Pressable>
      ) : null}
    </View>
  )
}

/** Closed drawer: round avatar + relation (or @name) underneath, iOS-contact style. Tap → their chat. */
function Bubble({ name, title }: { name: string; title: string }) {
  return (
    <Pressable
      disabled={!name}
      onPress={() => router.push(`/messages/${name}` as Href)}
      accessibilityRole="button"
      accessibilityLabel={`Chat with ${title}`}
      className="items-center gap-1.5 py-2 active:scale-95"
    >
      <Avatar name={name} size={56} />
      <Text numberOfLines={1} className="w-full px-1 text-center font-sans text-xs text-ink">
        {title}
      </Text>
    </Pressable>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View>
      <Band>{title}</Band>
      <View className="py-1">{children}</View>
    </View>
  )
}

function SkeletonRows() {
  return (
    <View className="gap-4 px-5 py-2" accessibilityLabel="Loading">
      {[0, 1, 2, 3].map((i) => (
        <View key={i} className="flex-row items-center gap-4">
          <View className="size-11 rounded-full bg-surface-2" />
          <View className="h-4 w-40 rounded-full bg-surface-2" />
        </View>
      ))}
    </View>
  )
}
