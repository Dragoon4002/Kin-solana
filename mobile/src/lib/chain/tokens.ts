import { address, type Address } from '@solana/kit'
import { TOKEN_PROGRAM_ADDRESS } from '@solana-program/token'
import { mainnet, TOKENS } from '../market'
import { rpc, USDC_MINT } from './chain'

// Everything the connected wallet holds, read straight from chain: SOL + every token account (classic SPL and Token-2022),
// on devnet (what Kin uses) and mainnet (what Trade/Swap use). Zero-balance token accounts are left out.

const TOKEN_2022 = address('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb')

export type Net = 'devnet' | 'mainnet'
export type Holding = { net: Net; mint: string; symbol: string | null; amount: number; cg: string | null }

type Parsed = { mint: string; tokenAmount: { uiAmount: number | null; uiAmountString: string } }

function known(net: Net, mint: string): { symbol: string; cg: string | null } | null {
  if (net === 'devnet') return mint === USDC_MINT ? { symbol: 'USDC', cg: 'usd-coin' } : null
  const t = TOKENS.find((x) => x.mint === mint)
  return t ? { symbol: t.symbol, cg: t.cg } : null
}

async function holdings(net: Net, owner: Address): Promise<Holding[]> {
  const r = net === 'devnet' ? rpc : mainnet
  const [sol, ...lists] = await Promise.all([
    r.getBalance(owner).send(),
    ...[TOKEN_PROGRAM_ADDRESS, TOKEN_2022].map((programId) =>
      r.getTokenAccountsByOwner(owner, { programId }, { encoding: 'jsonParsed' }).send(),
    ),
  ])
  const tokens = lists
    .flatMap((l) => l.value)
    .map((a) => (a.account.data as unknown as { parsed: { info: Parsed } }).parsed.info)
    .filter((i) => Number(i.tokenAmount.uiAmountString) > 0)
    .map((i): Holding => {
      const k = known(net, i.mint)
      return { net, mint: i.mint, symbol: k?.symbol ?? null, amount: Number(i.tokenAmount.uiAmountString), cg: k?.cg ?? null }
    })
  return [{ net, mint: 'SOL', symbol: 'SOL', amount: Number(sol.value) / 1e9, cg: 'solana' }, ...tokens]
}

/** Both networks; a network that fails to answer comes back as null (shown as "couldn't load"). */
export async function walletTokens(owner: Address): Promise<Record<Net, Holding[] | null>> {
  const [devnet, main] = await Promise.all([holdings('devnet', owner).catch(() => null), holdings('mainnet', owner).catch(() => null)])
  return { devnet, mainnet: main }
}
