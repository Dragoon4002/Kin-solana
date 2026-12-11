# Circle join link (mobile)

## Purpose
A friend taps a circle invite link (`https://getkin.space/circle/join#<circleId>`, made by `circleLinkUrl` in
`mobile/src/lib/links/circleLinks.ts`, shared from `InviteSheet` in `mobile/src/app/circle/[id].tsx`) and lands in the
native app on the circle's invite screen, puts down the deposit and takes the next open seat. Web twin:
`app/src/app/circle/join/page.tsx`.

## What already exists (reuse, don't rebuild)
- `mobile/src/app/circle/[id].tsx`: non-members already get `Invite` (port of the web join page: amount, cadence,
  pot, "N of M spots filled", "Your turn: k of M", deposit card, "Put down X and join" → `joinCircle(c.id)` then
  `registerMe()`, refetch → member view). Full/running → "This circle is full. Ask for a new one." + "Open Kin".
  Polls every 10 s (react-query).
- `mobile/src/app/circle/index.tsx`: "Got an invite link?" paste field → `/circle/<id>` (takes text after `#`).
- `parseCircleLink(fragment)` (`lib/links/circleLinks.ts`) → `Address | null` via `toAddress` (`isAddress` check).
- `joinCircle(id)` (`lib/chain/tx.ts:157`): fetches circle, `circleJoinIx`, `send` (simulate → MWA sign → confirm).
- `getCircle(id)` / `circlePhase(c)` / `same()` (`lib/chain/programs.ts:236/252/23`). `getCircle` throws when the
  circle closed (finished or everyone left) → `humanError` shown.
- `connect()` (`lib/chain/account.ts:97`) = MWA authorize; `useMe()` (`components/programs/kit.tsx`).

## Gaps (what this feature adds)
1. **No deep link route.** Opening `kin://circle/join#<id>` or the https link hits no screen (`+not-found`).
2. **App Links not declared.** `app.json` has `scheme: "kin"` only; the shared link is https, so Android opens the
   browser (web join page). Manifest today: VIEW filter for `kin` / `exp+kin` only.
3. **Not-connected visitor is stuck.** `Invite` renders the join button `disabled={!canJoin}` with no way to connect.
4. **Scan ignores circle links.** `lib/links/scan.ts` `KIN_PATHS` lacks `/circle/join` → "That's not a Kin code".

## User flow
1. Friend taps link (WhatsApp etc.) → Android opens Kin (App Link verified, or `kin://` link) → `/circle/join#id`.
2. `circle/join.tsx` parses the hash → `router.replace('/circle/<id>')` (bad/missing id → "This invite link looks
   incomplete. Ask your friend to share it again." + "Open Kin").
3. `/circle/[id]` → `Invite`. Not connected → "Connect wallet to join" (calls `connect()`, MWA opens Phantom); once
   connected the button becomes "Put down X and join".
4. Join → one wallet approval → success haptic → refetch → member view (Table, Pay, etc.).
Also: scanning a circle-link QR or pasting it into Scan → same `/circle/<id>`.

## Deep link handling
- expo-router 58.0.35 (installed) keeps the URL fragment: `fromDeepLink` returns `host + pathname + ?qs + hash`
  (`node_modules/expo-router/build/fork/extractPathFromURL.js`), and `getStateFromPath` puts it in param `'#'`
  (`fork/getStateFromPath-forks.js:466`). So `kin://circle/join#abc` and `https://getkin.space/circle/join#abc` both
  resolve to route `circle/join` with `useLocalSearchParams<{ '#': string }>()['#'] === 'abc'`.
  Static `circle/join.tsx` outranks dynamic `circle/[id].tsx`.
- Chosen: tiny route file `src/app/circle/join.tsx` that reads `'#'` and `<Redirect>`s. Covers cold start, warm start
  and in-app `router.push('/circle/join#id')` alike. Rejected `+native-intent.tsx` `redirectSystemPath` (works cold +
  warm per installed `link/linking.js`/`getLinkingConfig.js`, but no help for in-app pushes and docs warn the path is
  unvalidated input; route file is fewer moving parts).
- App Links: `android.intentFilters` in `app.json` with `autoVerify: true`, `scheme https`, `host getkin.space`,
  `pathPrefix /circle/join` (narrow: only links the app can serve). Needs `npx expo prebuild` / `pnpm android` rebuild.
  Verification needs `https://getkin.space/.well-known/assetlinks.json` (web side) with `package_name
  space.getkin.app` and the SHA-256 of the signing cert (debug keystore: `keytool -list -v -keystore
  android/app/debug.keystore -alias androiddebugkey -storepass android`). Until it's served, dev bypass:
  `adb shell pm set-app-links-user-selection --user cur --package space.getkin.app true getkin.space`, or test with
  `adb shell am start -a android.intent.action.VIEW -d "kin://circle/join#<id>" space.getkin.app`.
  Note: unverified https links open in the browser on Android 12+, so without assetlinks the web join page still
  handles it (no regression).

## Edge cases
| Case | Behaviour |
|---|---|
| Bad / missing hash | join.tsx: "This invite link looks incomplete…" + Open Kin |
| Circle closed / unknown id | `[id].tsx` error: `humanError(getCircle error)` |
| Full or running | Invite: "This circle is full. Ask for a new one." + Open Kin (existing) |
| Already a member | `[id].tsx` shows member view (existing; `mine` check) |
| Last seat taken while viewing | join fails → `humanError` (program code) in Invite; 10 s poll flips to "full" |
| Not connected | "Connect wallet to join" → `connect()`; cancel → error text via `humanError` |
| Low SOL / USDC | `send` simulate → mapped copy in `lib/chain/errors.ts` (existing) |
| Wallet not ready on cold start | `useMe()` undefined until `WalletBridge` restores; button shows connect, flips when ready |

## Copy
- Bad link: "This invite link looks incomplete. Ask your friend to share it again." (web verbatim)
- Connect: "Connect wallet to join" (crypto words allowed for this feature).
- Rest: existing `Invite` copy (verbatim port of web).

## Doc findings (versions installed: expo-router 58.0.35, expo-linking 58.0.17, @wallet-ui/react-native-kit 4.4.2, @solana/kit 8.6.0)
- Hash = special search param `'#'` (`useLocalSearchParams`, `router.setParams({ '#': … })`):
  https://docs.expo.dev/router/reference/url-parameters/ . Docs don't state deep-link hash survival; confirmed in
  installed source (above).
- `+native-intent` `redirectSystemPath({ path, initial })`, native-only, "Do not crash inside this function", path not
  guaranteed valid: https://docs.expo.dev/router/advanced/native-intent/
- App Links `intentFilters` + `autoVerify` + `public/.well-known/assetlinks.json` (JSON, `application/json`, https):
  https://docs.expo.dev/linking/android-app-links/ (their example JSON contains a `//` comment; strip it).
- Verify / debug (`pm get-app-links`, `pm verify-app-links --re-verify`, Android 15 re-verifies periodically, up to 7
  days): https://developer.android.com/training/app-links/verify-android-applinks
- No new @wallet-ui / @solana/kit APIs used: `connect()` / `send` wrappers already in `lib/chain/account.ts` / `tx.ts`.

## Implementation plan (exact files)
Create
- `mobile/src/app/circle/join.tsx` (~15 lines): `useLocalSearchParams<{ '#'?: string }>()`, `parseCircleLink`,
  `<Redirect href={`/circle/${id}`} />` or bad-link `Screen`.

Edit
- `mobile/src/app/circle/[id].tsx` `Invite`: when `!canJoin` show `Button "Connect wallet to join"` → `run(connect)`
  instead of a disabled join button (pass `onConnect`). Update the two "No /circle/join screen" comments.
- `mobile/src/app/circle/index.tsx`: comment only (link now also opens directly).
- `mobile/src/lib/links/scan.ts`: add `"/circle/join"` to `KIN_PATHS`.
- `mobile/src/app/scan.tsx` `handle()`: `if (path.startsWith('/circle/join'))` → `router.replace(path)` before the
  `/send` check.
- `mobile/app.json`: `android.intentFilters` (https, getkin.space, `/circle/join`, autoVerify).

Shared / outside `mobile/` (main agent): `app/public/.well-known/assetlinks.json` (package `space.getkin.app`, debug +
release SHA-256), served as `application/json` (check `app/vercel.json`/Next headers). Optional: web join page
"Open in app" button (`kin://circle/join#id`).

Verify: `pnpm exec tsc --noEmit`, `pnpm lint:check`, rebuild, `adb ... -d "kin://circle/join#<id>"` cold + warm,
bad hash, full circle, not-connected → connect → join on devnet.
