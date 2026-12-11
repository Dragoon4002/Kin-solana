# Money overview (mobile) — `/money`

Status: Phase 1 (research + plan). No code yet.

## Purpose
One screen answering "where is all my money?": wallet balance plus every place Kin programs hold money that is mine or on its way to me. Read-only; rows deep-link to the existing detail screens where mobile has one.

Stack route `mobile/src/app/money.tsx` (not a tab). Root `Stack` in `mobile/src/app/_layout.tsx` is file-based with `headerShown: false`, so no registration needed.

## Layout
`ListScreen` (title "Money", back `/home`, pull to refresh) from `components/programs/kit.tsx`:

1. **Hero**: `Amount` (xl, `secret`) = **Total yours**; muted sub-line "In your wallet ₹X · Held in Kin ₹Y". If currency != USD, USD line (same as web page).
2. **Coming to you** (only if > 0): one muted line, sum of incoming (not in total).
3. Sections (`Band` + `Row`s), each hidden when empty and loaded; per-section skeleton/error:
   | Section | Row title | Row sub | Trail | href |
   |---|---|---|---|---|
   | Wallet | "Wallet" | "Ready to spend" | balance | — |
   | Savings jars | jar name (`jarMeta(id)`) | "Jar" | pot balance | `/jars/[id]` |
   | Pots | "Family pot" | "For n people · ₹target goal" | pot balance | — (no mobile route) |
   | Allowances | `useWho(other)` | "You give · ₹left still yours" / "You get · ₹ ready to collect" | yours-part | `/allowance/[id]` |
   | Circles | "Savings circle" | "Round r of n · deposit" | my deposit | `/circle/[id]` |
   | Held money | kind label (Gift/Chore/Bill/Reserve/Invoice/Link) + `useWho` | "You sent" / "Coming to you" / "Waiting for your OK" | amount | — |
   | AutoPay | `useWho(payee/payer)` | "₹amt every {unitOf} · k left" | locked-and-not-due (payer) / due-now (payee) | — |
4. Footer: `CoinGeckoNote` (rates drive local-currency display, rule 9).

Empty state (everything zero/empty): `EmptyState icon="money"` "Nothing here yet" / "Money people send you shows up here."

## What counts as "yours" (sum rules)
Program facts checked in `solana/programs/kin/src/*.rs`:
- **Wallet**: `getBalance(me)` (`lib/chain/activity.ts`, `fetchMaybeToken` on the USDC ATA; 0 if no ATA).
- **Jars** (`isJar`): pot balance, 100% mine.
- **Other pots**: balance belongs to beneficiaries. If I'm a beneficiary: my share `balance * bps / 10000` counts as *coming to you*. If only creator: shown, not counted.
- **Streams**: payer → `amount - vestedNow` is refundable on cancel → *yours*. Payee → `accrued(s)` (collectable now) → *yours*; rest of unvested (`amount - withdrawn - accrued`) → *coming to you*. Payer part = `s.amount - s.withdrawn - accrued(s)` (exact bigint, matches program).
- **Escrows** (`listEscrows(me)`, no kind filter): `from === me` → *yours* (held, refundable/expiring); `to === me` (and not from me) → *coming to you*; approver-only → shown, not counted. `to === ZERO` (link) with `from === me` → yours.
- **Circles**: `members[i].deposit` where `address === me` → *yours* (refundable). Pool balance is not counted (it pays out to the round's member).
- **Mandates** (`listMandates(me)` in `lib/chain/mandates.ts`): vault = `amount * (periods - paid)`. Cancel sends due ones to payee, rest to payer. Payer → `amount * (periods - paid - dueCount(m))` *yours*; payee → `amount * dueCount(m)` *coming to you*.

Total yours = wallet + jars + stream-payer-left + stream-payee-accrued + escrows-sent + circle deposits + mandate-payer-not-due.
Pure functions in a new `lib/chain/overview.ts` so they are testable without RN.

## Data / methods (all existing, no new chain code)
| Data | Function | File | RPC calls |
|---|---|---|---|
| balance | `getBalance(me)` | `mobile/src/lib/chain/activity.ts` | 1 getAccountInfo |
| pots + jars | `listPots(me)`, `isJar` | `mobile/src/lib/chain/programs.ts` | 1 gPA (unfiltered by owner! all pots) + 1 getMultipleAccounts |
| streams | `listStreams(me)`, `accrued` | same | 2 gPA (memcmp @8, @40) |
| escrows | `listEscrows(me)` | same | 3 gPA (@8, @72, @136) |
| circles | `listCircles(me)` | same | 1 gPA (all circles) + 1 getMultipleAccounts |
| mandates | `listMandates(me)`, `dueCount` | `mobile/src/lib/chain/mandates.ts` | 2 gPA (@8, @40) |

Per full load: **9 getProgramAccounts + 2 getMultipleAccounts + 1 getAccountInfo = 12 requests**, fired in parallel.
Jar names: `jarMeta(id)` (kit.tsx, localStorage). Names: `useWho`/`WhoAvatar` (kit.tsx, cached `staleTime: Infinity`).

## Loading / error strategy
- One `useQuery` per source (6), not `useQueries`: each section owns its own pending/error state and they already run in parallel; `useQueries`+`combine` adds nothing here. Reuse existing cache keys so Home/allowance/circle screens share data: `['balance', me]`, `['circles', me]`, `['streams', me]`. New keys: `['pots', me]` (all pots; Home's `['jars', me]` holds a filtered list, different shape), `['escrows', me]`, `['mandates', me]`.
- `staleTime: 30_000` on the program lists (avoid re-scanning on every back/forward); balance keeps Home's `refetchInterval: 6000` only while focused (`useIsFocused`). Program lists never poll (gPA budget, see below).
- **Partial failure**: a failed section shows "Couldn't load. Tap to try again." (row → `q.refetch()`); other sections render. Hero total: show it once all *counted* sources settled; if any failed, show total with a muted "Some places didn't load" note instead of a wrong-looking exact figure. Keep last good data on refetch miss (react-query default).
- Pull to refresh: `Promise.all(qs.map(q => q.refetch()))`; `refreshing` = any `isRefetching`.
- Read errors use own copy ("Couldn't load. Try again."), not `humanError` (its fetch branch says "Couldn't send right now", wrong for reads).
- `enabled: !!me`; no wallet → `EmptyState` + connect is handled by existing account flow (same as allowance index).

## Edge cases
- No USDC ATA → balance 0 (handled by `fetchMaybeToken`).
- Stream finished (`now >= end`) but not withdrawn → payee accrued = rest; payer part 0.
- Stream where I'm both payer and payee (self) → count once (payer part + accrued = amount - withdrawn).
- Escrow from me to me → count once as yours.
- Escrow approver only (not from/to) → show under "Waiting for your OK", not counted.
- Mandate where I'm payer and payee → count `amount*(periods-paid)` once.
- Pot where I'm creator and beneficiary but not sole (not a jar) → share as coming-to-you.
- Settled/closed records disappear (program closes them) → no "settled" filtering needed.
- Private mode: every amount via `Amount secret` / `Money` (they honour `usePrivate`).
- Big lists: devnet has few accounts; pots/circles scan all of that type (existing `ponytail:` comment) — ceiling noted, not fixed here.
- 429 from public devnet: sections fail independently; retry on tap. `EXPO_PUBLIC_SOLANA_RPC` can point at a private RPC.

## Copy
Crypto words allowed in UI (per task), but keep Kin voice: "Money", "Total yours", "In your wallet", "Held in Kin", "Coming to you", "Savings jars", "Family pots", "Allowances", "Savings circles", "Held money", "AutoPay", "Ready to collect", "Still yours", "Waiting for your OK", "Couldn't load. Try again.", "Nothing here yet". Amounts via `formatMoney` (local currency, 2 dp).

## Doc findings (checked 2026-12-12)
Installed: `@solana/kit` 8.6.0 (`@solana/rpc-api` 8.6.0), `@solana-program/token` 0.18.0, `@tanstack/react-query` 5.108.7 (package.json `^5.90.7`).
- **getProgramAccounts** (kit 8.6.0 types, `node_modules/@solana/rpc-api/dist/types/getProgramAccounts.d.ts`): `filters` = `memcmp {offset: bigint, bytes, encoding: 'base58'|'base64'}` | `dataSize: bigint`, **max 4 filters**; `encoding: 'base64'` returns `[data, 'base64']`; optional `dataSlice`, `withContext`, `minContextSlot`; default commitment from `createSolanaRpc` = `confirmed`. Nothing deprecated; `scan()` in programs.ts already matches (2 filters). Ref: https://solana.com/docs/rpc/http/getprogramaccounts (429'd on fetch; verified from installed types instead).
- **getTokenAccountBalance**: present and current in kit 8.6.0, but the codebase uses `fetchMaybeToken` (getAccountInfo + decode) which returns 0 for a missing ATA instead of throwing — keep it.
- **Public devnet RPC limits** (https://github.com/solana-foundation/solana-com, `apps/docs/content/docs/en/references/clusters.mdx`; mirrored at https://solana.com/docs/references/clusters): 100 req / 10 s per IP; **40 req / 10 s per IP for a single RPC method**; 40 concurrent connections; 40 connections / 10 s; 100 MB / 30 s; "subject to change". → One load = 9 gPA; ~4 rapid refreshes in 10 s (plus Home's own gPA) hits the 40/10 s gPA cap. Hence no polling of lists, `staleTime` 30 s, and shared cache keys. Third-party providers (QuickNode, Helius) throttle gPA separately on paid plans too.
- **useQueries v5** (https://tanstack.com/query/v5/docs/framework/react/reference/useQueries): `useQueries({ queries, combine?, subscribed? }, queryClient?)`; without `combine` returns results array in order; inline `combine` re-runs every render (needs stable ref). Not used — 6 plain `useQuery` calls are simpler and equally parallel.

## Implementation plan (exact files)
Create:
- `mobile/src/app/money.tsx` — the screen (queries, sections, rows).
- `mobile/src/lib/chain/overview.ts` — pure `yours`/`incoming` helpers per record type + `totals(...)`.
- `mobile/test/overview.test.ts` — vitest, one case per sum rule + self-payer/payee edge cases (pattern of `mobile/test/mandates.test.ts`).

Edit: none of mine. Entry point needs a shared-file change by main agent (see below).

Verify: `cd mobile && npx tsc --noEmit && npx vitest run test/overview.test.ts && pnpm lint:check`; run on device with a devnet wallet that has a jar, allowance, circle, escrow, mandate.

## Needs from main agent (shared files)
- An entry link to `/money`: e.g. make the Home balance card tappable (`mobile/src/app/(tabs)/home.tsx`) or add a `Row href="/money"` in `mobile/src/app/(tabs)/me.tsx`. I won't touch either.
