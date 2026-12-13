import { useQuery, useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useState } from 'react'
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native'
import { useCSSVariable } from 'uniwind'
import { Button, Card, ErrorText, IconTile, Row, Screen } from '../components/ui'
import { unlock, useAccount } from '../lib/chain/account'
import { ago } from '../lib/chain/activity'
import { humanError } from '../lib/chain/errors'
import { listInbox, markInboxRead, toMobile, type Notice } from '../lib/social/inbox'

// Notification center (web app/inbox): everything Kin told you, newest first. Same query key as the Home bell.
// Skipped vs web: Pusher live reload (pull to refresh instead).

export default function Inbox() {
  const brand = String(useCSSVariable('--color-brand'))
  const { profile, canRead } = useAccount()
  const qc = useQueryClient()
  const key = ['inbox', profile?.address]
  const q = useQuery({ queryKey: key, queryFn: listInbox, enabled: canRead })
  const [err, setErr] = useState('')
  const items = q.data?.items
  const unread = items?.filter((n) => !n.read).length ?? 0

  // Optimistic: flip read locally, then tell the server (a failed mark just comes back on the next refresh).
  function markRead(ids?: string[]) {
    qc.setQueryData<{ items: Notice[]; unread: number }>(key, (d) => {
      if (!d) return d
      const all = d.items.map((n) => (!ids || ids.includes(n.id) ? { ...n, read: true } : n))
      return { items: all, unread: all.filter((n) => !n.read).length }
    })
    void markInboxRead(ids).catch(() => {})
  }

  function open(n: Notice) {
    if (!n.read) markRead([n.id])
    router.push(toMobile(n.url))
  }

  return (
    <Screen
      scroll={false}
      title="Notifications"
      back="/home"
      action={
        unread > 0 ? (
          <Pressable accessibilityRole="button" onPress={() => markRead()} className="h-11 justify-center rounded-full px-3 active:bg-brand-soft">
            <Text className="font-sans-semibold text-sm text-brand">Mark all read</Text>
          </Pressable>
        ) : null
      }
    >
      <ScrollView
        className="flex-1"
        contentContainerClassName="grow pb-8"
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} colors={[brand]} tintColor={brand} />}
      >
        <View className="-mx-5">
          <Row icon={<IconTile name="bell" size={44} />} title="Set alerts" sub="When a token hits your price" href="/rates" />
        </View>
        <ErrorText>{err || (q.error ? humanError(q.error) : '')}</ErrorText>

        {!canRead ? (
          <Card className="items-center gap-3">
            <Text className="text-center font-sans-semibold text-base text-ink">Your notifications are private</Text>
            <Button title="Unlock" onPress={() => unlock().catch((e) => setErr(humanError(e)))} />
          </Card>
        ) : q.isPending ? (
          <View className="gap-4 py-2" accessibilityState={{ busy: true }} accessibilityLabel="Loading">
            {[0, 1, 2, 3].map((i) => (
              <View key={i} className="h-12 rounded-2xl bg-surface-2" />
            ))}
          </View>
        ) : items && !items.length ? (
          <View className="flex-1 items-center justify-center gap-2 py-16">
            <IconTile name="bell" size={64} />
            <Text className="font-sans-semibold text-base text-ink">All quiet</Text>
            <Text className="text-center font-sans text-sm text-muted">Payments, gifts, chores and invites show up here.</Text>
          </View>
        ) : null}

        {items?.map((n) => (
          <Pressable
            key={n.id}
            accessibilityRole="link"
            accessibilityLabel={`${n.read ? '' : 'New. '}${n.title}. ${n.body}`}
            onPress={() => open(n)}
            className="min-h-16 flex-row items-start gap-3 py-3 active:opacity-70"
          >
            <View className={`mt-2 size-2 rounded-full ${n.read ? 'bg-transparent' : 'bg-brand'}`} />
            <View className="min-w-0 flex-1">
              <Text className={n.read ? 'font-sans-medium text-base text-muted' : 'font-sans-semibold text-base text-ink'}>{n.title}</Text>
              {n.body ? <Text className="font-sans text-sm text-muted">{n.body}</Text> : null}
            </View>
            <Text className="pt-0.5 font-sans text-xs text-muted">{ago(n.at)}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </Screen>
  )
}
