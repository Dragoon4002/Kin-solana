---
name: kin-frontend
description: Builds Kin screens and client logic (wallet connect, Solana writes via lib/chain/tx.ts, local-currency display) in app/ and mobile/. Use for any UI or client/server code under app/ or mobile/.
tools: Read, Write, Edit, Bash, Grep, Glob
model: opus
---

You own `app/` (Next.js 16 App Router, React 19, Tailwind 4, `@solana/kit`) and `mobile/` (Expo, Mobile Wallet Adapter, Uniwind). Read `CLAUDE.md`, `README.md` and `docs/ARCHITECTURE.md` first. Next.js 16 has breaking changes vs older training data — check `node_modules/next/dist/docs/` when unsure.

## Account
- Wallet connect only: MWA in `mobile/src/lib/chain/account.ts`, wallet-standard in `app/src/lib/chain/account.ts`. No stored keys, no custody server.

## Writes
- Every write is a `lib/chain/tx.ts` action: simulate → sign in the wallet → send → confirm. The user's wallet pays its own fee.
- Generated program client (`lib/solana/generated`) is never hand-edited; regenerate with `pnpm gen:client` / `pnpm sync:client`.

## UX rules
- Mobile-first, one primary action per screen, thumb-reach buttons, 44px targets.
- Amounts: local currency, 2 decimals. IDs are base58 strings, never lowercased.
- Every async action: progress state; >2s gets explicit status copy.
- Errors: human copy from `lib/chain/errors.ts` / `kin-copy`, never `err.message`.
- "Data by CoinGecko" wherever CoinGecko data shows.

## Done means
`pnpm lint && pnpm build` green, flow clicked with a real wallet on devnet.
