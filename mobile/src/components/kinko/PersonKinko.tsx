import { useQuery } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import { useAccount } from '../../lib/chain/account'
import type { Address } from '../../lib/chain/chain'
import { nameOf } from '../../lib/chain/names'
import { publishedLook, subscribeDirectory } from '../../lib/social/contacts'
import { Kinko, type Look, type Mood } from './Kinko'

type Props = { size?: number; mood?: Mood; avatar?: boolean; viewBox?: string }

const AVATAR_SKINS = ['classic', 'mint', 'sunset', 'night', 'gold']
const AVATAR_FACES = ['smile', 'grin', 'sleepy', 'wink', 'cool']

/** Stable default character for someone who hasn't published a look: same name → same Kinko (web lib/ui/kinko.ts). */
function lookForName(name = ''): Look {
  let h = 0
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return { skin: AVATAR_SKINS[h % AVATAR_SKINS.length], expression: AVATAR_FACES[(h >>> 3) % AVATAR_FACES.length], accessories: [] }
}

/** Look to show for @name: their published look, else the stable default.
 *  ponytail: no on-phone closet in mobile yet, so my own look = my published one. */
export function useAvatarLook(name?: string): Look {
  const theirs = useSyncExternalStore(subscribeDirectory, () => publishedLook(name))
  return theirs ?? lookForName(name)
}

/** A person's Kinko: their published look, else the stable default. */
export function PersonKinko({ name, ...rest }: Props & { name?: string }) {
  return <Kinko look={useAvatarLook(name?.replace(/^@/, '') || undefined)} {...rest} />
}

/** Same, when you only have their account (e.g. circle members). */
export function AddressKinko({ address, ...rest }: Props & { address?: Address }) {
  const { data } = useQuery({ queryKey: ['name', address], queryFn: () => nameOf(address!), enabled: !!address, staleTime: Infinity })
  return <PersonKinko name={data || undefined} {...rest} />
}

/** The signed-in user's own Kinko. */
export function MyKinko(props: Props) {
  return <PersonKinko name={useAccount().profile?.name} {...props} />
}
