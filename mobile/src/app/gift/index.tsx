import { useQuery } from '@tanstack/react-query'
import { useLocalSearchParams } from 'expo-router'
import { useRef, useState } from 'react'
import { Text, View } from 'react-native'
import { GiftReveal } from '../../components/gift/GiftReveal'
import { GiftWrap, type GiftDraft } from '../../components/gift/GiftWrap'
import { timeLeft } from '../../components/gift/opens'
import { EmptyState, ListScreen, Loading, Pad, dateLabel, useAction, useMe, useNow, useWho } from '../../components/programs/kit'
import { Band, Button, Card, Chip, ErrorText, Ico, IconTile } from '../../components/ui'
import { useAccount } from '../../lib/chain/account'
import type { Address } from '../../lib/chain/chain'
import { humanError } from '../../lib/chain/errors'
import { formatMoney, fromLocal } from '../../lib/chain/money'
import { nameOf, resolveName } from '../../lib/chain/names'
import { canRelease, listEscrows, same, type Escrow } from '../../lib/chain/programs'
import { createEscrow, refundEscrow, releaseEscrow } from '../../lib/chain/tx'
import { createGiftLink, listGiftLinks, type GiftLink } from '../../lib/links/giftLinks'
import { localAmount } from '../../lib/links/payLink'
import { api, loadNameTrie, recordPayment } from '../../lib/social/contacts'

// "$500 when you graduate": money that opens on a date (web app/gift/page.tsx). Send = GiftWrap, open = GiftReveal.
// Name gifts: the recipient taps Open gift from the date (anyone may pay it out; no keeper runs it for them).
// The message on a name gift lives in /api/gift-notes (the held money has no field for it); gift links carry it in the URL.

type Opening = { amount: bigint; from: Address; sender: string; msg: string; id: Address }

export default function Gifts() {
  const me = useMe()
  // Price-alert push: /gift?to=@name&amount=&cur= opens the note pre-filled; the sender still signs.
  const params = useLocalSearchParams<{ to?: string; amount?: string; cur?: string }>()
  const [prefill, setPrefill] = useState<Partial<GiftDraft> | undefined>(() =>
    params.to ? { to: params.to.replace(/^@/, '').toLowerCase(), amount: localAmount(params.amount, params.cur) } : undefined)
  const [creating, setCreating] = useState(!!prefill)
  const [opening, setOpening] = useState<Opening | null>(null)
  const gifts = useQuery({ queryKey: ['gifts', me], queryFn: () => listEscrows(me!, 'gift').then((r) => r.escrows), enabled: !!me })
  const links = useQuery({ queryKey: ['giftLinks', me], queryFn: () => listGiftLinks(me!), enabled: !!me })
  const reload = () => (gifts.refetch(), links.refetch())

  if (creating)
    return (
      <NewGift me={me} initial={prefill} onClose={() => (setCreating(false), setPrefill(undefined), reload())} />
    )
  if (opening)
    return (
      <GiftReveal amount={opening.amount} sender={opening.sender} msg={opening.msg} onOpen={() => releaseEscrow(opening.id)}
        onLeave={() => (setOpening(null), reload())} />
    )

  const forMe = gifts.data?.filter((e) => same(e.to, me)) ?? []
  const sentGifts = gifts.data?.filter((e) => !same(e.to, me)) ?? []
  const sentLinks = links.data ?? []
  const none = !!gifts.data && !!links.data && !gifts.data.length && !links.data.length
  const error = gifts.error ?? links.error

  async function open(e: Escrow) {
    // Note + sender name are nice-to-have: a failed read still opens the gift.
    const [msg, sender] = await Promise.all([
      api<{ body: string | null }>(`/api/gift-notes?id=${e.id}`).then((n) => n.body ?? '', () => ''),
      nameOf(e.from).catch(() => ''),
    ])
    setOpening({ amount: e.amount, from: e.from, sender, msg, id: e.id })
  }

  return (
    <ListScreen title="Gifts" back="/explore" refreshing={gifts.isRefetching || links.isRefetching} onRefresh={reload}
      footer={<Button title="Send a gift" onPress={() => setCreating(true)} />}>
      <Pad>
        <ErrorText>{error ? humanError(error) : null}</ErrorText>
      </Pad>
      {(gifts.isPending || links.isPending) && !!me ? <Loading /> : null}
      {none ? <EmptyState icon="gift" title="No gifts yet" sub="Send money that opens on their birthday, or when they graduate." /> : null}
      {forMe.length ? (
        <View>
          <Band>For you</Band>
          <Pad className="gap-3">{forMe.map((e) => <GiftCard key={e.id} e={e} me={me} onOpen={() => open(e)} />)}</Pad>
        </View>
      ) : null}
      {sentGifts.length + sentLinks.length ? (
        <View>
          <Band>Sent by you</Band>
          <Pad className="gap-3">
            {sentLinks.map((g) => <GiftLinkCard key={g.id} g={g} me={me} onDone={reload} />)}
            {sentGifts.map((e) => <GiftCard key={e.id} e={e} me={me} />)}
          </Pad>
        </View>
      ) : null}
    </ListScreen>
  )
}

function GiftCard({ e, me, onOpen }: { e: Escrow; me?: Address; onOpen?: () => Promise<void> }) {
  const now = useNow()
  const { busy, error, run } = useAction()
  const mine = same(e.to, me)
  const who = useWho(mine ? e.from : e.to, me)
  const locked = now < e.unlockAt
  const ready = canRelease(e, now)
  return (
    <Card className={mine && ready ? 'bg-brand-soft' : ''}>
      <View className="flex-row items-center gap-3">
        <IconTile name={locked ? 'lock' : 'gift'} />
        <View className="min-w-0 flex-1">
          <Text numberOfLines={1} className="font-sans-semibold text-base text-ink">{mine ? `From ${who}` : `For ${who}`}</Text>
          <Text numberOfLines={1} className="font-sans text-sm text-muted">
            {locked ? `Opens ${dateLabel(e.unlockAt)}` : mine ? 'Ready to open' : 'Ready for them to open'}
          </Text>
        </View>
        {mine && locked ? (
          <View accessibilityLabel="Hidden until it opens"><Ico name="lock" size={22} className="text-muted" /></View>
        ) : (
          <Text className="font-display text-2xl text-ink">{formatMoney(e.amount)}</Text>
        )}
      </View>
      {locked ? <Chip icon="schedule">{`Opens in ${timeLeft(e.unlockAt - now)}`}</Chip> : null}
      <ErrorText>{error}</ErrorText>
      {mine && ready && onOpen ? <Button busy={busy} onPress={() => void run(onOpen)}>Open gift</Button> : null}
    </Card>
  )
}

/** A dated gift I sent as a link, still waiting to be opened. Take back = only after it expired unopened. */
function GiftLinkCard({ g, me, onDone }: { g: GiftLink; me?: Address; onDone: () => void }) {
  const now = useNow()
  const { busy, error, run } = useAction()
  const locked = now < g.unlockAt
  const canTakeBack = same(g.from, me) && now >= g.expiresAt
  return (
    <Card>
      <View className="flex-row items-center gap-3">
        <IconTile name={locked ? 'lock' : 'link'} />
        <View className="min-w-0 flex-1">
          <Text className="font-sans-semibold text-base text-ink">Gift link</Text>
          <Text numberOfLines={1} className="font-sans text-sm text-muted">
            {canTakeBack ? 'Never opened' : locked ? `Opens ${dateLabel(g.unlockAt)}` : `Ready to open until ${dateLabel(g.expiresAt)}`}
          </Text>
        </View>
        <Text className="font-display text-2xl text-ink">{formatMoney(g.amount)}</Text>
      </View>
      <ErrorText>{error}</ErrorText>
      {canTakeBack ? <Button kind="soft" busy={busy} onPress={async () => (await run(() => refundEscrow(g.id))) && onDone()}>Take it back</Button> : null}
    </Card>
  )
}

function NewGift({ me, onClose, initial }: { me?: Address; onClose: () => void; initial?: Partial<GiftDraft> }) {
  const { profile } = useAccount()
  const trie = useQuery({ queryKey: ['nameTrie'], queryFn: loadNameTrie, staleTime: 60_000 }).data // no suggestions on failure; exact lookup still works
  const to = useRef<Address | null>(null) // resolved in check, used by send
  return (
    <GiftWrap
      from={profile?.name ?? ''}
      onClose={onClose}
      initial={initial}
      suggest={(p) => trie?.suggest(p, 6) ?? []}
      check={async (d) => {
        if (d.mode === 'link') return null
        to.current = await resolveName(d.to)
        if (!to.current) return 'No one on Kin with that name yet.'
        return same(to.current, me) ? "That's you. Pick someone else." : null
      }}
      send={async (d, unlockAt) => {
        const value = fromLocal(d.amount)
        if (d.mode === 'link') return (await createGiftLink(value, unlockAt, d.msg.trim())).url
        const who = to.current!
        const { id } = await createEscrow({ amount: value, to: who, unlockAt })
        void recordPayment(who, value)
        // Best effort, the gift is already held. Asks the wallet to sign once more (proves it's the sender).
        if (d.msg.trim()) void api('/api/gift-notes', 'POST', { id, body: d.msg.trim() }).catch(() => {})
      }}
    />
  )
}
