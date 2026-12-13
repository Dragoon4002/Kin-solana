import { useQuery } from '@tanstack/react-query'
import { router, useIsFocused, type Href } from 'expo-router'
import { useState } from 'react'
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native'
import { useCSSVariable } from 'uniwind'
import { PersonPicker } from '../../components/people/PersonPicker'
import { Avatar, Button, Card, Chip, ErrorText, IconTile, Row, Screen } from '../../components/ui'
import { unlock, useAccount } from '../../lib/chain/account'
import { ago } from '../../lib/chain/activity'
import { humanError } from '../../lib/chain/errors'
import { listRequests } from '../../lib/social/contacts'
import { listThreads, preview } from '../../lib/social/messages'
import { useRates } from '../../lib/rates'

// Web app/messages: your chats, latest first. Skipped vs web: Chats/Requests tabs (strangers get a "New" chip instead).
// ponytail: polls every 10 s while open; Pusher would need a new dep on mobile.

export default function Messages() {
  useRates() // payment previews in local currency
  const brand = String(useCSSVariable('--color-brand'))
  const focused = useIsFocused()
  const { profile, canRead } = useAccount()
  const q = useQuery({ queryKey: ['threads', profile?.address], queryFn: listThreads, enabled: canRead, refetchInterval: focused ? 10_000 : false })
  // Only with a read session: the count must never prompt the wallet on its own.
  const reqs = useQuery({ queryKey: ['requests', profile?.address], queryFn: listRequests, enabled: canRead })
  const waiting = reqs.data?.incoming.filter((r) => r.status === 'open').length ?? 0
  const [picking, setPicking] = useState(false)
  const [err, setErr] = useState('')
  const threads = q.data ?? []

  return (
    <Screen
      wide
      scroll={false}
      title="Messages"
      back="/contacts"
      action={
        <Pressable accessibilityRole="button" onPress={() => setPicking((v) => !v)} className="h-11 justify-center rounded-full bg-brand-soft px-4 active:scale-95">
          <Text className="font-sans-semibold text-sm text-brand">{picking ? 'Cancel' : '+ New'}</Text>
        </Pressable>
      }
    >
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-2 pb-8"
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} colors={[brand]} tintColor={brand} />}
      >
        {picking ? (
          <View className="px-5">
            <PersonPicker label="Message who?" onPick={(p) => p && (setPicking(false), router.push(`/messages/${p.address}` as Href))} />
          </View>
        ) : null}
        <Row
          icon={<IconTile name="request" size={44} />}
          title="Requests"
          sub="Pay or chase what's owed"
          href="/requests"
          trail={
            waiting > 0 ? (
              <View accessibilityLabel={`${waiting} waiting for you`} className="h-7 min-w-7 items-center justify-center rounded-full bg-brand px-2">
                <Text className="font-sans-bold text-sm text-brand-ink">{waiting}</Text>
              </View>
            ) : undefined
          }
        />
        <View className="px-5"><ErrorText>{err || (q.error ? humanError(q.error) : '')}</ErrorText></View>

        {!canRead ? (
          <Card className="mx-5 items-center gap-3">
            <Text className="text-center font-sans-semibold text-base text-ink">Your messages are private</Text>
            <Button title="Unlock" onPress={() => unlock().catch((e) => setErr(humanError(e)))} />
          </Card>
        ) : q.isPending ? (
          <View className="gap-4 px-5 py-2" accessibilityState={{ busy: true }} accessibilityLabel="Loading">
            {[0, 1, 2].map((i) => (
              <View key={i} className="flex-row items-center gap-4">
                <View className="size-12 rounded-full bg-surface-2" />
                <View className="h-4 w-40 rounded-full bg-surface-2" />
              </View>
            ))}
          </View>
        ) : !threads.length && !q.error ? (
          <View className="items-center gap-2 px-5 py-16">
            <IconTile name="chat" size={64} />
            <Text className="font-sans-semibold text-base text-ink">No chats yet</Text>
            <Text className="text-center font-sans text-sm text-muted">Say hi to someone you send money to.</Text>
          </View>
        ) : null}

        {threads.map((t) => (
          <Pressable
            key={t.with.address}
            accessibilityRole="button"
            onPress={() => router.push(`/messages/${t.with.address}` as Href)}
            className="min-h-16 flex-row items-center gap-3 px-5 py-3 active:bg-surface-2"
          >
            <Avatar name={t.with.name} size={48} />
            <View className="min-w-0 flex-1">
              <View className="flex-row items-center gap-2">
                <Text numberOfLines={1} className={`shrink text-base text-ink ${t.unread ? 'font-sans-bold' : 'font-sans-semibold'}`}>@{t.with.name || 'someone'}</Text>
                {t.status === 'request' ? <Chip tone="warn">New</Chip> : t.status === 'blocked' ? <Chip tone="bad">Blocked</Chip> : null}
              </View>
              <Text numberOfLines={1} className={`font-sans text-sm ${t.unread ? 'text-ink' : 'text-muted'}`}>{preview(t.last, profile?.address)}</Text>
            </View>
            <View className="shrink-0 items-end gap-1">
              <Text className="font-sans text-xs text-muted">{ago(t.last.at)}</Text>
              {t.unread > 0 ? (
                <View className="h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1">
                  <Text className="font-sans-bold text-[11px] text-brand-ink">{t.unread}</Text>
                </View>
              ) : null}
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </Screen>
  )
}
