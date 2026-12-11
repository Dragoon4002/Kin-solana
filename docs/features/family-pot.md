# Family pot (mobile)

## Purpose
Shared pot many people pay into. Paid to 1–5 people (equal split). Each time the pot holds `target`, the program pays that out by itself and starts a new round; extra carries over. Use case: siblings abroad chip in monthly for Mum. Port of web `/pot`, `/pot/[id]`, `/pot/join` to `mobile/` (Expo Router). A savings jar is a pot whose only recipient is its creator (`isJar`). Jars live on `/jars` and are kept out of this feature.

## User flow
1. **List** `/pot`: my pots (I created them, they pay me, or I chipped in on this device). Each row shows a ring with %, "For @mum", and "X of Y". Also a "Got a pot link?" paste field (same as the circle index), plus a "Start a pot" button.
2. **Create** (inline `NewPot` on `/pot`, same as `NewJar`): "Who is it for?" with a choice of One person or A few people (max 5, chips plus `PersonPicker`). Then "Goal each month" (`MoneyInput`), then **Start pot**. `createPot(target, bens, bps)` with equal bps (first person gets the rounding remainder) → `router.replace('/pot/<id>')`.
3. **Share join link** on `/pot/[id]`: an Invite family sheet with:
   - Send on WhatsApp (`Linking.openURL('https://wa.me/?text=…')`)
   - Share another way (`Share.share({ message })`)
   - Copy link (`expo-clipboard`)

   The link is `potLinkUrl(id)` = `${WEB_URL}/pot/join#<id>`. Anyone can contribute, so there is no invite key and no join step onchain.
4. **Members add money** on `/pot/[id]`: Chip in sheet → `contributePot(id, amount)` → `txEvents(sig)`. If `PotPaid` is present, `Celebrate` ("The pot is full!") runs, and `recordPayment` runs when there is one recipient. Then refetch. A "This round" list aggregates `potAdds` for `pot.round`, biggest first. A "Paid out N× · total" chip comes from `potPayouts`.
5. **Payout/close**: the creator or any recipient sees "Pay out what's there now" (or "Take what's there now" when I am the sole recipient). Confirm sheet → `closePot(id)` → `router.replace('/pot')`. The account is gone after this.
6. **Opening a link in the app**:
   - `kin://pot/<id>` opens `/pot/[id]` automatically (scheme `kin` is in app.json).
   - `kin://pot/join?id=<id>` or `…#<id>` → `/pot/join`, which parses the id and redirects to `/pot/[id]`.
   - The paste field on `/pot` also works.
   - `https://getkin.space/pot/join#…` opens the web companion until App Links are set up (see findings).

## Data / methods (all exist, no lib changes needed)
| What | Function | File |
|---|---|---|
| List (creator/recipient) | `listPots(me)` then `.filter(p => !isJar(p))` | `mobile/src/lib/chain/programs.ts` |
| Read one | `getPot(id)`: throws when closed | same |
| Adds / payouts | `potAdds(id)`, `potPayouts(id)` (`.catch(() => [])`) | same |
| Payout event | `txEvents(sig)` → `PotPaid` | same |
| Jar check | `isJar(p)`, `same(a,b)` | same |
| Create | `createPot(target, bens, bps)` → `{ sig, id }` | `mobile/src/lib/chain/tx.ts` |
| Chip in | `contributePot(id, amount)`: adds missing recipient USDC accounts when this add fills the pot | same |
| Close | `closePot(id)`: creator or recipient; splits balance, closes | same |
| Link | `potLinkUrl(id)`, `parsePotLink(fragment)` | `mobile/src/lib/links/potLinks.ts` |
| Ids | `toAddress(raw)` | `mobile/src/lib/chain/chain.ts` |
| Money | `formatMoney`, `fromLocal` | `mobile/src/lib/chain/money.ts` |
| Errors | `humanError` (via `useAction`) | `mobile/src/lib/chain/errors.ts` |
| Social | `recordPayment`, `registerMe` | `mobile/src/lib/social/contacts.ts` |
| UI | `Screen, Button, Band, Row, Ring, Amount, Chip, Sheet, ErrorText, IconTile, Field, CoinGeckoNote` | `mobile/src/components/ui.tsx` |
| Kit | `ListScreen, Pad, MoneyInput, Choice, EmptyState, Loading, useAction, useMe, useWho, WhoAvatar` | `mobile/src/components/programs/kit.tsx` |
| Picker | `PersonPicker` (`exclude` prop) | `mobile/src/components/people/PersonPicker.tsx` |
| Party | `Celebrate` | `mobile/src/components/kinko/Celebrate.tsx` |

Program (`solana/programs/kin/src/pot.rs`):
- `pot_create(id, target>0, bens 1..5, bps sum 10000, each >0)`.
- `pot_contribute(amount>0)`: anyone can call. It pays `floor(vault/target)×target` and `round += n`.
- `pot_close`: creator or recipient only (else `Unauthorized`). It splits the vault, closes vault + pot, and rent goes to the creator.
- Events: `PotCreated`, `PotContributed{round}`, `PotPaid{round,amount}`, `PotClosed`.

React-query keys follow jars: `['pots', me]` and `['pot', id]`. `['pot', id]` is already used by jars and has the same shape, so it is fine to share.

## Edge cases
- **Pot is a jar** (sole recipient = creator) on `/pot/[id]`: `router.replace('/jars/<id>')`.
- **Closed/unknown pot**: `getPot` throws. Show "This pot has closed or the link is wrong." plus a Back button. A bad id from `toAddress` gets the same screen.
- **No wallet connected (link opener)**: show a pot preview (the web join page body). The Chip in button triggers `me()`, which connects through MWA. Don't auto-prompt the wallet on view; reads use `rpc` only.
- **Contributor isn't creator/recipient**: `listPots` won't return the pot, so a sibling loses it. Fix: remember the pot ids I opened or chipped into on the device (`localStorage` key `kin.pots.seen`, same mechanism as `jarMeta`/`rates`). Merge with `listPots` on `/pot` via `getPot` per id, and drop ids that throw (closed). ponytail: device-only, so a sibling sees it again after re-pasting the link on a new phone.
- **Creator picks only themself**: that is a jar. Exclude `me` from the picker, or block with "For your own savings use a jar".
- **Duplicate picks**: dedupe with `same()`. Cap at 5 (`MAX_BEN`).
- **Fill payout creates recipient USDC accounts**: the contributor pays the small SOL deposit. Low SOL maps to `NEED_SOL` copy (errors.ts).
- **Race**: if someone else's contribution fills the pot first, `contributePot`'s local "pays out?" guess can be wrong, the recipient account may be missing, and simulation fails before the wallet prompt. Show the human error and refetch. The retry then works.
- **Over-fill**: excess carries over. A big add can pay several rounds at once (`PotPaid.amount = n×target`), so the celebrate amount uses the event, not the target.
- **Close with 0 balance**: hide the button (`pot.balance > 0n`), same as web.
- **No USDC account / not enough**: `NOT_ENOUGH` copy. Link to `/test-money` is optional (skip).
- **Android `Share.share` always resolves `sharedAction`**, so dismissal can't be detected. Don't show "shared ✓". Only Copy link shows "Link copied ✓".
- **History**: `potAdds` is one `getTransaction` per signature (limit 50). Fine for one pot.

## Copy (from web; crypto words allowed but not needed)
- List: title "Family pots". Intro "Chip in together from anywhere. When the pot is full, it pays out by itself." Empty state: "No pots yet" / "Brothers and sisters abroad, one pot for Mum's monthly costs." Section "Your pots". Button "Start a pot". Paste field "Got a pot link?" / "Paste it here" / "Open pot".
- New: "New pot", "Who is it for?" (One person | A few people), "Add a person", "Each payout is split equally between N people (up to 5).", "Goal each month", hint "Paid out the moment the pot reaches it.", "Once it's ready, share a link — anyone in the family can chip in.", button "Start pot".
- Detail: "For @mum", ring "Filled", "X / Y", "X to go — then it pays out by itself[, split between N people].", chip "Paid out N× · total ✓", band "This round", empty "No one has chipped in yet this round.", buttons "Chip in", "Invite family", "Pay out what's there now" / "Take what's there now".
- Sheets:
  - Chip in: "Chip in", hint "X fills the pot.", "Add to pot".
  - Invite family: "Anyone with the link can see the pot and chip in.", "Send on WhatsApp", "Share another way", "Copy link"/"Link copied ✓". Message: "Chip in to our family pot on Kin — it pays out by itself when full. Tap to see it: <link>".
  - Close: "Pay out X now?", "It's split between N people and the pot closes." / "The pot closes after this.", "Family can start a new one any time.", "Pay out and close".
- Preview (not a member): "Your family is chipping in to a pot", "X of Y · it pays out by itself when full".
- Celebrate: "The pot is full!", "It's on its way to them. Everyone chipped in.", share "Our family pot just filled up on Kin 🎉".

## Doc findings (checked 2026-12-12)
| Lib | Installed | Latest | Finding |
|---|---|---|---|
| `@solana/kit` | 8.6.0 | 8.6.0 (`npm view`) | Nothing called directly; all via `tx.ts` / `programs.ts`. Up to date. |
| `@wallet-ui/react-native-kit` | 4.4.2 | 4.4.2 (`npm view`) | Exports `MobileWalletProvider`, `useMobileWallet` (now generic `useMobileWallet<Client>()` returning `{ client, connect, … }`), `createSolanaDevnet`; no deprecations in `dist/types`. Feature doesn't touch it (`account.ts` bridge does). |
| `expo-router` | 58.0.35 | SDK 58 | "Deep linking is automatically enabled for all of your app's screens", so `kin://pot/<id>` needs no code. `src/app/+native-intent.tsx` `redirectSystemPath({ path, initial })` can rewrite incoming URLs (native only, no app state, must not throw). |
| `expo-linking` | 58.0.17 | — | `useLinkingURL()`, `getInitialURL()`, `parse()` are available. `parse()` documents path/host/query, with no mention of fragment, so `pot/join` should read `?id=` first and fall back to splitting the raw URL on `#` (`parsePotLink`). |
| `react-native` `Share` | 0.88.0 | docs 0.89 | `Share.share(content, options?)` is not deprecated. `message` or `url` is required. On Android it always resolves `sharedAction`; `dismissedAction` is iOS-only. Repo already uses `Share.share({ message })` in `send.tsx` and `circle/[id].tsx`. |
| `expo-sharing` | not installed | — | Not needed: it shares files. Text share uses RN `Share` (from memory, not re-checked). No install. |
| Android App Links | — | — | Needs `android.intentFilters` with `autoVerify: true`, `VIEW`, `BROWSABLE`+`DEFAULT`, and `https` host+pathPrefix in app.json. Also `/.well-known/assetlinks.json` (`delegate_permission/common.handle_all_urls`, `package_name` `space.getkin.app`, `sha256_cert_fingerprints`), served as JSON over HTTPS. Android 15+ re-verifies in the background (up to 7 days). Unverified https links open in the browser on Android 12+ (Android 12 behaviour change, from memory). |

Sources:
- https://docs.expo.dev/linking/overview/
- https://docs.expo.dev/linking/into-your-app/
- https://docs.expo.dev/linking/android-app-links/
- https://docs.expo.dev/router/advanced/native-intent/
- https://reactnative.dev/docs/share
- https://developer.android.com/training/app-links/verify-android-applinks
- https://developer.android.com/about/versions/12/behavior-changes-all#web-intent-resolution (memory)
- `mobile/node_modules/@wallet-ui/react-native-kit/{README.md,dist/types}`

**Consequence**: the shared WhatsApp link (https) opens the web companion on phones today. The app path is `kin://…`, the paste field, or scan. App Links are an optional later step that touches shared files (see below).

## Implementation plan
Create (owned):
- `mobile/src/app/pot/index.tsx`: list (`ListScreen`, `useQuery(['pots', me])` = `listPots` without jars, merged with remembered ids), paste-link field, and an inline `NewPot` form (Choice, `PersonPicker` chips, `MoneyInput`, `createPot`).
- `mobile/src/app/pot/[id].tsx`: detail and member-less preview:
  - Ring, adds, payouts
  - Chip in / Invite / Close sheets
  - `Celebrate`, and remember the id on open
  - redirect jars
- `mobile/src/app/pot/join.tsx`: read `id` param, or the `#` fragment from `Linking.useLinkingURL()`, via `parsePotLink`/`toAddress`, then `router.replace('/pot/<id>')`. On a bad link, show "This link looks incomplete. Ask for it to be shared again." plus Open Kin.
- `mobile/src/components/pot/PotFor.tsx`: `PotFor({ p, me })`, the "@a, @b, you" names (one child `Who` per address because `useWho` is a hook). `seenPots` helpers (`rememberPot`, `seenPots`) via `localStorage` (~10 lines total) in `components/pot/seen.ts`.
- `mobile/test/pot.test.ts` (optional, one check): equal-bps split sums to 10000 for 1..5. Only if the split is in `components/pot/`, as `splitBps(n)`.

Edit: none outside the above. The Explore `/pot` tile already points at `/pot` (currently unmatched route; becomes live).

Verify: `cd mobile && npx tsc --noEmit && pnpm lint:check && pnpm test`. On a devnet phone, with 2 wallets:
1. Create a pot.
2. Share it.
3. From the 2nd wallet: paste the link, then chip in.
4. Fill it → celebrate.
5. Close → it leaves the list.
