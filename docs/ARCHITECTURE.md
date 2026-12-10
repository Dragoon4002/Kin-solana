# Kin — Architecture (Solana)

## Overview
Native Android app (`mobile/`, Expo + MWA) and Next.js PWA ↔ wallet (Phantom-style) ↔ Solana devnet program `kin` (`8BS7dSf31zsGmfFAtoW9JFNPxuYQEL86Paxa5A9iW4wY`). USDC (6 dec, classic SPL Token). Neo4j/Pusher/web-push handle phonebook, messages and notifications off-chain.

## Program (`solana/programs/kin`)
| Module | Accounts (PDA seeds) | Purpose |
|---|---|---|
| names | `name`[handle], `owner`[owner] | one permanent @handle per wallet |
| escrow | `escrow`[sender,id] + ATA vault | timelock/earmark, invoice (approver), claim link (claim key), refund on expiry, approver reject |
| stream | `stream`[payer,id] | linear allowance; withdraw (crank), cancel |
| pot | `pot`[creator,id] | split to ≤5 beneficiaries (bps) on reaching target; close |
| circle | `circle`[creator,id] | savings circle: deposits, rounds, slashing of defaulters |
| mandate | `mandate`[payer,id] | prefunded autopay; permissionless collect |

Rules: no admin, classic SPL Token only (`Program<Token>`), `transfer_checked`, vault = ATA owned by PDA, stored mint checked everywhere, remaining_accounts validated by `util::load_atas`, events per state change, custom errors (codes 6000+ mapped in `app/src/lib/chain/errors.ts`). Permissionless cranks: escrow release, stream withdraw, mandate collect, circle settle.

## App (`app/src`)
- `lib/{chain,links,social,ui,server}` — chain = Solana code; links = share links; social = phonebook/messages; ui = theme/sound/etc.
- `lib/chain/chain.ts` RPC/cluster, addresses · `lib/chain/account.ts` wallet connection/session · `lib/chain/ixs.ts` instruction builders · `lib/chain/tx.ts` actions (create missing token accounts → simulate → sign → send) · `lib/chain/programs.ts`, `lib/chain/mandates.ts` readers · `lib/solana/generated` Codama client (`pnpm gen:client`).
- `app/api/*`: Neo4j graph (contacts, requests, invoices, chores, bills, trips), push, pusher auth, session. No relay/faucet.
- Receipts read transactions via RPC (`details/Proof.tsx`). Pay codes use Solana Pay (`lib/chain/walletUri.ts`).

## Mobile app (`mobile/` — Solana Mobile track entry, in progress)
- Expo app scaffolded from `npx solana-mobile@latest create -t expo-kit-anchor` (MWA prewired via @wallet-ui/react-native-kit). `src/lib/chain/account.ts` bridges the MWA hook to the same async API the web lib uses; `src/lib/rates.ts` = CoinGecko rates client; localStorage = expo-sqlite shim (polyfill.js).
- Wallet: Mobile Wallet Adapter `transact()` → authorize + sign-in message; every write signed via MWA (same simulate → sign → send → confirm order as `lib/chain/tx.ts`). Fake Wallet for emulator/judges.
- Program client: reuse Codama output (`app/src/lib/solana/generated`) — share or copy, never hand-edit.
- Talks to the Vercel backend (`app/src/app/api/*`) for names/contacts/messages/push.
- Phone features: camera QR (expo-camera), NFC tap (pay codes), Expo push, Android widget.

## CoinGecko (via proxy)
- `app/src/app/api/cg/*` (planned) — thin allowlisted proxy; `COINGECKO_API_KEY` server-only, never `NEXT_PUBLIC_`, never in APK. Short cache (e.g. 60s) to stay in rate limits.
- Uses: `simple/price` (USDC → local fiat, replaces `FX_STATIC` in `lib/chain/money.ts`), onchain token price + pools on network `solana` (pay with other holdings).
- Rate alerts: scheduled job reads rates → Expo push to subscribed devices.
- Attribution "Data by CoinGecko" wherever a rate/price is shown.

## Not built / removed
Passkeys, on/off ramps, relayer (fee payer), scheduled keeper, indexer.

## Risks
Frozen USDC accounts can lock circles/pots; open circle joining; final circle settle with 12 members near tx size limit; two prompts for approve+release.
