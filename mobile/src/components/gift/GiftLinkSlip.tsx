import { router, type Href } from 'expo-router'
import type { ReactNode } from 'react'
import { Share, Text, View } from 'react-native'
import { formatMoney } from '../../lib/chain/money'
import type { GiftLink } from '../../lib/links/giftLinks'
import { Kinko } from '../kinko/Kinko'
import { dateLabel, useNow } from '../programs/kit'
import { Big, Cols, Dash, Field, Label, Slip, SlotNote, SlotWait, Stamp, TicketCountdown } from '../receipt/Slip'
import { Button, Screen } from '../ui'
import { GiftPill } from './GiftNote'
import { timeLeft } from './opens'

// A gift link that isn't ready to open (not yet, expired, the sender's own) or can't be read (bad link, gone):
// printed on a slip, status = a stamp (web components/gift/GiftLinkSlip.tsx). Ready gifts get GiftReveal.

export type SlipState =
  | { kind: 'incomplete' }
  | { kind: 'loading' }
  | { kind: 'gone' }
  | { kind: 'gift'; info: GiftLink & { sender: string }; message: string; fromMe: boolean; url: string }

const money = (n: number) => formatMoney(BigInt(Math.trunc(n)))
const home = () => router.replace('/home' as Href)

export function GiftLinkSlip({ s }: { s: SlipState }) {
  const now = useNow()
  const footer = <Button kind="ghost" onPress={home}>Open Kin</Button>
  if (s.kind === 'incomplete')
    return (
      <Screen title="Gift" footer={footer}>
        <SlotNote title="LINK INCOMPLETE">This gift link looks incomplete. Ask the sender to share it again.</SlotNote>
      </Screen>
    )
  if (s.kind === 'loading')
    return (
      <Screen title="Gift">
        <SlotWait text="Unwrapping your gift…" />
      </Screen>
    )
  if (s.kind === 'gone')
    return (
      <Screen title="Gift" footer={footer}>
        <SlotNote bad title="COULDN'T OPEN THE GIFT">This gift is no longer available. It was already opened or taken back.</SlotNote>
      </Screen>
    )

  const { info, message, fromMe, url } = s
  const from = info.sender ? `@${info.sender}` : 'Someone'
  const locked = now < info.unlockAt
  const expired = now >= info.expiresAt
  let title: string, note: string, stamp: ReactNode = null
  if (fromMe) {
    title = 'YOUR GIFT LINK'
    note = expired ? 'Nobody opened it in time. Take it back in Gifts.' : "Share this link with the person it's for."
    if (expired) stamp = <Stamp tone="warn">NOT OPENED</Stamp>
  } else if (expired) {
    title = `A GIFT FROM ${from.toUpperCase()}`
    note = `This gift wasn't opened in time. Ask ${from} to send it again.`
    stamp = <Stamp tone="bad">EXPIRED</Stamp>
  } else {
    title = `A GIFT FROM ${from.toUpperCase()}`
    note = `Opens on ${dateLabel(info.unlockAt)}. Come back to this link then and tap the gift to open it.`
  }

  return (
    <Screen
      title="Gift"
      footer={
        <>
          {fromMe && !expired ? <Button kind="soft" onPress={() => Share.share({ message: `A gift for you on Kin 🎁 ${url}` }).catch(() => {})}>Share gift link</Button> : null}
          {footer}
        </>
      }
    >
      <Slip label="Gift">
        {fromMe ? <GiftPill /> : <Kinko size={72} mood={expired ? 'sad' : 'happy'} />}
        <Text className="text-center font-mono text-sm font-bold tracking-[0.2em] text-paper-ink">{title}</Text>
        {message ? <Text className="max-w-72 text-center font-display text-lg text-paper-ink">“{message}”</Text> : null}
        <Dash />
        <Big value={Number(info.amount)} format={money} label="GIFT" />
        {stamp}
        {locked && !expired ? (
          <>
            <Dash />
            <Label>OPENS IN {timeLeft(info.unlockAt - now).toUpperCase()}</Label>
            <TicketCountdown seconds={info.unlockAt - now} />
          </>
        ) : null}
        <Dash />
        <Cols>
          <Field k="FROM" v={from} />
          <Field k="OPENS" v={dateLabel(info.unlockAt)} />
        </Cols>
        <View>
          <Text className="text-center font-mono text-xs text-paper-muted">{note}</Text>
        </View>
      </Slip>
    </Screen>
  )
}
