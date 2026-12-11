import { Text } from 'react-native'
import { useWho } from '../programs/kit'
import type { Address } from '../../lib/chain/chain'

const Who = ({ a, me, you }: { a: Address; me?: Address; you: string }) => <>{useWho(a, me, you)}</>

/** "@mum, @dad, you" — who a pot pays (web kit PotFor). Renders inside a <Text>. */
export function PotFor({ p, me, you = 'you' }: { p: { beneficiaries: Address[] }; me?: Address; you?: string }) {
  return (
    <Text>
      {p.beneficiaries.map((b, i) => (
        <Text key={b}>
          {i ? ', ' : ''}
          <Who a={b} me={me} you={you} />
        </Text>
      ))}
    </Text>
  )
}
