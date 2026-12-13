import type { ReactNode } from 'react'
import { Pressable, Text, View } from 'react-native'
import type { Address } from '../../lib/chain/chain'
import { formatMoney } from '../../lib/chain/money'
import { THEMES, type PacketClaim, type ThemeKey } from '../../lib/links/packetLinks'
import { Band, CoinGeckoNote, Row } from '../ui'
import { Pad, WhoAvatar, useWho } from '../programs/kit'

// Red packet bits shared by /packet (create, my packets) and /packet/open (claim).

/** Festival envelope: theme colors + emoji only. */
export function Envelope({ theme, children }: { theme: ThemeKey; children?: ReactNode }) {
  const t = THEMES[theme]
  return (
    <View className="items-center gap-3 rounded-[28px] px-6 py-10" style={{ backgroundColor: t.bg }}>
      <Text style={{ fontSize: 64 }}>{t.emoji}</Text>
      <Text className="font-display text-2xl" style={{ color: t.fg }}>{`Happy ${t.name}`}</Text>
      {children}
    </View>
  )
}

/** Text in the envelope's ink color. */
export const EnvText = ({ theme, big, children }: { theme: ThemeKey; big?: boolean; children: ReactNode }) => (
  <Text className={`text-center ${big ? 'font-display text-5xl' : 'font-sans text-base'}`} style={{ color: THEMES[theme].fg }}>{children}</Text>
)

export function ThemePicker({ value, onChange }: { value: ThemeKey; onChange: (t: ThemeKey) => void }) {
  return (
    <View className="flex-row flex-wrap gap-2">
      {(Object.keys(THEMES) as ThemeKey[]).map((k) => (
        <Pressable
          key={k}
          accessibilityRole="button"
          accessibilityLabel={THEMES[k].name}
          accessibilityState={{ selected: k === value }}
          onPress={() => onChange(k)}
          className="h-12 flex-row items-center gap-2 rounded-full px-4 active:scale-95"
          style={{ backgroundColor: THEMES[k].bg, opacity: k === value ? 1 : 0.55 }}
        >
          <Text>{THEMES[k].emoji}</Text>
          <Text className="font-sans-semibold text-sm" style={{ color: THEMES[k].fg }}>{THEMES[k].name}</Text>
        </Pressable>
      ))}
    </View>
  )
}

function ClaimRow({ c, me, luckiest }: { c: PacketClaim; me?: Address; luckiest: boolean }) {
  const who = useWho(c.claimer, me)
  return (
    <Row icon={<WhoAvatar a={c.claimer} />} title={who} sub={luckiest ? 'Luckiest share' : undefined} trail={<Text className="font-sans-semibold text-base text-ink">{formatMoney(c.amount)}</Text>} />
  )
}

/** Who got how much, in claim order (local currency). */
export function ClaimList({ claims, shares, random, me }: { claims: PacketClaim[]; shares?: number; random: boolean; me?: Address }) {
  if (!claims.length) return null
  const top = random && claims.length > 1 ? claims.reduce((a, b) => (b.amount > a.amount ? b : a)) : null
  return (
    <View>
      <Band>{shares ? `Opened ${claims.length} of ${shares}` : `Opened by ${claims.length}`}</Band>
      {claims.map((c) => <ClaimRow key={c.claimer} c={c} me={me} luckiest={c === top} />)}
      <Pad>
        <CoinGeckoNote />
      </Pad>
    </View>
  )
}

const themeKey = (id: string) => `kin.packet.${id}`
export const rememberTheme = (id: string, t: ThemeKey) => localStorage.setItem(themeKey(id), t)
export const themeOf = (id: string): ThemeKey => {
  const t = localStorage.getItem(themeKey(id))
  return t && t in THEMES ? (t as ThemeKey) : 'lny'
}
