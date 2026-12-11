# Gifts (mobile)

Owner: Gifts feature agent. Scope: `mobile/` native Android screens. Status: research done, not built.
Source port: web `app/src/app/gift/{page,open/page}.tsx` + `app/src/components/gift/{GiftNote,GiftWrap,GiftReveal,GiftLinkSlip}.tsx` + `kd-gift`/`kd-open` CSS in `app/src/app/globals.css` (user-approved Oct 13 demo, todo §H).

## Purpose
"$500 when you graduate": send money wrapped with a note that can only be opened from a date. Two kinds:
- **To a Kin name**: held for @name until the date; then @name (or anyone) can pay it out to them. It's theirs from the start: never comes back.
- **As a gift link**: held behind a one-time key in the link; whoever opens the link on/after the date collects it. Sender can take it back 60 days after the date if nobody collected it.

## How it works onchain (`solana/programs/kin/src/escrow.rs`, no program change)
- One escrow account per gift (PDA `["escrow", sender, id_u64]`, vault ATA owned by it). Fields used: `sender, to, claim_key, amount, unlock_at, expires_at`.
- Kind is derived client-side (`kindOf` in `lib/chain/programs.ts`): `to != ZERO && unlockAt > 1` → `"gift"`; `to == ZERO` (claim key) → `"link"`, and a link with `unlockAt > 0` is a **gift link** (`listGiftLinks`).
- `escrow_release` (anyone): `now >= unlock_at`, not expired, no approver → pays `to`, closes account. Name gifts have `expires_at = 0` → never expire, `refund` always fails (6006) = "can't come back".
- `escrow_claim` (claim key signs, connected wallet picks destination + pays fee): `now >= unlock_at` else **6003 Locked**; after `expires_at` → **6005 Expired**. Closes account.
- `escrow_refund` (sender): only `now >= expires_at` (else **6006**). Gift links: `expires_at = unlock_at + 60d`.
- Settled gifts **close** → record gone. "Already opened" and "taken back" are indistinguishable onchain (both = account missing). `settled` is always false on a readable record.
- No keeper/relayer on Solana: a name gift does **not** open by itself. The recipient taps Open (= `releaseEscrow`). Web copy "It opens by itself on …" is outdated → change (see Copy).

## Existing mobile pieces (reuse, no changes needed)
- `mobile/src/lib/links/giftLinks.ts`: `createGiftLink(value, unlockAt, message) → {url, id, sig}` (url = `${WEB_URL}/gift/open#<id>.<key>&m=<msg>`), `parseGiftLink(fragment)`, `readGiftLink(id)` (throws when gone), `openGift(id, key)` (= `collectLink` → `claimEscrow`), `listGiftLinks(me)`, `isBound` (always false now).
- `mobile/src/lib/chain/tx.ts`: `createEscrow({amount, to, unlockAt})`, `releaseEscrow(id)` (creates recipient ATA if missing), `claimEscrow(id, signer)`, `refundEscrow(id)`. All via `sendIxs` (simulate → MWA sign → send → confirm).
- `mobile/src/lib/chain/programs.ts`: `listEscrows(me, "gift")`, `getEscrow`, `canRelease(e, now)`, `same`, `ZERO`, `nowSec`.
- `mobile/src/lib/chain/names.ts`: `resolveName(handle)`, `nameOf(addr)`, `HANDLE_RE`. `lib/chain/money.ts`: `fromLocal`, `formatMoney`, `currencySymbol`. `lib/chain/errors.ts`: `humanError` (6003/6005/6006/6007 already mapped). `lib/chain/account.ts`: `useAccount`, `connect`.
- `mobile/src/lib/social/contacts.ts`: `api(path, method, body)` (GET uses read token; POST to `/api/gift-notes` needs a fresh signed message = 1 extra wallet prompt, cached 4 min), `loadNameTrie()` (`.suggest(prefix, n)`), `recordPayment`, `addContact`, `registerMe`. **No separate gift-notes client needed**: `api<{body: string|null}>(\`/api/gift-notes?id=${id}\`)` and `api('/api/gift-notes','POST',{id, body})`.
- Server `app/src/app/api/gift-notes/route.ts`: GET (sender/recipient only), POST (sender only, checked onchain via `getEscrow`, first write wins, max 120 chars, 30/h). Notes only for name gifts; gift links carry the message in the URL (`&m=`).
- UI: `components/ui.tsx` (`Screen, Button, Card, Band, Row, Chip, IconTile, Countdown, Tabs, Field, ErrorText, Avatar, Delivered, Rise, Empty`), `components/programs/kit.tsx` (`ListScreen, Pad, MoneyInput, Choice, EmptyState, Loading, useMe, useWho, useNow, useAction, dateLabel`), `components/receipt/Slip.tsx` (`Slip, SlotWait, SlotNote, Dash, Label, Big, Field, Cols, Stamp, TicketCountdown`) for GiftLinkSlip, `components/kinko/Kinko.tsx`, `react-native-svg` (bow), `expo-haptics`, RN `Share`.
- Placeholders to replace: `mobile/src/app/gift/index.tsx`, `mobile/src/app/gift/open.tsx`. Explore tile `/gift` exists.
- Note: the brief mentioned `components/receipt/Ticket.tsx` with a reanimated + gesture pattern. It does not exist; `ReceiptTicket.tsx`/`Slip.tsx` use RN core `Animated` (no gestures, pull-to-tear skipped). There is **no reanimated or gesture-handler usage anywhere in `mobile/src`**.

## User flows
### Send (`/gift` → "Send a gift")
1. Note form (the note IS the form, like web): Tabs "To a Kin name" / "As a gift link". Rows on the paper: `@name` (TextInput, a-z0-9_ lowercased, trie suggestions in a floating list below row 0) · amount (symbol + decimal-pad TextInput) · message (multiline, max 120, font shrinks 20→14) · "from @me".
2. Under the note: date row = `Choice` presets [In 2 min · Tomorrow · In a week · In a month · Pick date]. "Pick date": three-field day/month/year `Field` (no date-picker lib installed; ponytail: add `@react-native-community/datetimepicker` only if user asks). Opens at 09:00 local on the date; "In 2 min" = now+120 fixed at tap.
3. "Send gift" → `check`: name mode → `resolveName` ("No one on Kin with that name yet." / "That's you. Pick someone else.").
4. Wrap animation starts (fold → into box → lid) and HOLDS at closed until the send resolves:
   - name: `createEscrow({amount: fromLocal(amt), to, unlockAt})` → `recordPayment(to, value)` → if msg: `api('/api/gift-notes','POST',{id, body})` best-effort (2nd wallet prompt; failure ignored, gift is already held).
   - link: `createGiftLink(value, unlockAt, msg)` → url.
   - Throw → note reopens + `ErrorText(humanError(e))`. After 2.5 s held: "Almost there…".
5. Lift + fly off → **On its way** screen: "The gift will reach @x" / "…whoever you send it to", `Countdown`, opens date/time, take-back line; link mode: "Send on WhatsApp" (`Linking.openURL('whatsapp://send?text=…')`, fallback `Share.share`), "Share another way" (`Share.share({message: text + url})`), Done.

### Gifts list (`/gift`)
- `useQuery(['gifts', me])` → `listEscrows(me,'gift')`; `useQuery(['giftLinks', me])` → `listGiftLinks(me)`. Pull to refresh.
- "For you" (e.to == me): row icon lock/gift, "From @x", sub "Opens <date>" / "Ready to open"; amount hidden (lock icon) while locked; Countdown chip while locked; `canRelease` → "Open gift" → fetch note → **GiftReveal** with `onOpen = releaseEscrow(e.id)`.
- "Sent by you": name gifts ("For @x", "Opens <date>" / "Ready for them to open"), gift links ("Gift link", "Opens <date>" / "Ready for them to open" / "Never opened" after expiresAt → "Take back" → `refundEscrow`).
- Empty: "No gifts yet" / "Send money that opens on their birthday, or when they graduate." Footer "Send a gift".

### Receive a gift link (`/gift/open#<id>.<key>&m=…`)
- Read hash: `const { '#': hash } = useLocalSearchParams<{ '#'?: string }>()` (expo-router passes the raw fragment, undecoded, as param `#`). `parseGiftLink(hash)` → `readGiftLink(id)` + `nameOf(from)`.
- Ready (`now >= unlockAt`, record exists, not sender) → **GiftReveal**: box drops in → "Tap the gift to open it" → tap: if no wallet connected → `connect()` first; then burst + `openGift(id, key)` behind the animation → note rises + unfolds → "It's in your balance." stamp OPENED ✓ → drag note away (any direction) or "See my balance" → `router.replace('/home')`. Then `registerMe()`, `addContact({address: from, name: sender})`.
- Not ready / gone / own link / bad link → **GiftLinkSlip** (paper slip + stamp), see Edge cases.
- How the link reaches the app: today gift links are `https://getkin.space/gift/open#…` (web). Android only opens the app for (a) `kin://gift/open#…` (scheme already `kin`, expo-router handles it), (b) Scan/paste in `scan.tsx` once `/gift/open` is a known Kin path (shared change, see bottom), (c) Android App Links (shared change, optional).

## Edge cases + copy
| Case | Detect | UI |
|---|---|---|
| Bad / incomplete link | `parseGiftLink` null (no `#`, bad id, no key) | SlotNote "LINK INCOMPLETE" · "This gift link looks incomplete. Ask the sender to share it again." · Open Kin |
| Already opened / taken back | `readGiftLink` throws (account gone) | SlotNote bad "COULDN'T OPEN THE GIFT" · "This gift is no longer available." |
| Not unlocked yet | `now < unlockAt` | Slip "A GIFT FROM @X", message, amount, "OPENS IN 3 DAYS" + TicketCountdown, "Opens on <date>. Come back to this link then." Auto-flips to Reveal when countdown hits 0 (useNow). |
| Expired link (after unlock+60d, not collected) | `now >= expiresAt` | Recipient: "This gift has expired. Ask @x to send it again." (claim would 6005). Sender: "Take back" in list. |
| Sender opens own link | `same(from, me)` | "YOUR GIFT LINK" · "Share this link with the person it's for." · Share gift link |
| Race: opened by someone else between read and tap | claim fails (account missing / 6009) | Reveal error state: ErrorText + "Try again"; on retry `readGiftLink` → gone → Slip "no longer available" |
| Name gift locked (recipient list) | `now < unlockAt` | Lock icon instead of amount, "Opens <date>", Countdown chip; no button |
| Name gift take back | `expiresAt == 0` | never offered. On-its-way: "It's @x's now, so it can't come back to you." |
| Wallet reject / no fee money / low balance | `humanError` | existing copy ("Cancelled. Nothing was sent.", NEED_SOL, "Not enough in your balance.") |
| Note POST fails | catch | silent (gift already held); recipient sees no message |
| Message with `%` / bad encoding | `parseGiftLink` try/catch | gift still valid, empty message |
| Reduced motion | `useReducedMotion()` | skip drop/fold/fly: jump to closed/card states |

Copy changes vs web (Solana, no keeper): name gift on-its-way "Ready for @x to open on {date} at {time}." (not "opens by itself"); link: "The first person to open the link on {date} keeps it."; slip note for recipient-locked uses "Come back to this link then." Crypto words allowed but not needed; keep web's plain copy.

## Animation plan
**Library decision.** `react-native-reanimated@4.7.1`, `react-native-worklets@0.13.0`, `react-native-gesture-handler@3.5.1` are already **natively linked** (present in `android/app/build/generated/autolinking/.../PackageList.java`, pulled in by expo-router) but are **not direct deps** of `mobile/package.json`, so `import 'react-native-reanimated'` from `mobile/src` does **not resolve** under pnpm (checked with `require.resolve`). → main agent must add them as direct deps (same versions, no native change). Fallback if not: RN core `Animated` + `PanResponder` (pattern already in `components/receipt/Slip.tsx`); the plan below maps 1:1.

### Step A: plain version (ship first)
- Send: Note = flat paper card (no fold). Send → card `withTiming` scale 0.6 + translateY into a simple box (two `View`s + SVG bow), lid drops `withSpring`; hold; then `withSequence(crouch, fly up)`; `scheduleOnRN(setPhase,'done')` in the callback. On-its-way uses `entering={FadeInDown.delay(n)}`.
- Reveal: box `entering` drop via `withSequence` translateY (-600 → 0 → -36 → 0) + floor shadow scale; idle wiggle `withRepeat(withSequence(rotate…), -1)` in "wait"; tap = `Pressable` → `withSequence` pop scale, lid `withTiming` translate+rotate away, card rises `withSpring` from translateY 200/scale .5, haptic `impactAsync(Medium)` on tap and `notificationAsync(Success)` when money lands. Confetti: 26 `Animated.View`s with precomputed dx/dy/r (port `BITS` math), one shared progress `withTiming(1, 1100ms)` → per-bit `useAnimatedStyle` interpolate.
- Drag away (done only): `usePanGesture({ onUpdate: e => {x.value=e.translationX; y.value=e.translationY}, onDeactivate: e => hypot>110 ? fling (x*6,y*6) + scheduleOnRN(onLeave) : withSpring back })` inside a local `GestureHandlerRootView` in GiftReveal; style `translateX/Y + rotate x/25 deg`.

### Step B: fold + box (match web)
- Note = 3 panels of 110 px (`overflow: hidden`, each renders full NoteFace offset `marginTop: -110*k`, like web). Fold: p2 `rotateX 0→180deg` (transformOrigin top, 380 ms, `Easing.bezier(.45,0,.35,1)`), then p0 `rotateX 0→-180deg` (origin bottom, delay 360 ms); `transform: [{perspective: 1100}, {rotateX}]` + `backfaceVisibility: 'hidden'` + back face View pre-rotated 180deg ("For @x"). Shade overlay opacity 0→1 with the fold. Unfold on reveal = reverse.
- Box parts from web CSS (sizes in `kd-box-*`, `kd-ob-*`): back wall, front (brand + ribbon), lid (+ SVG bow `scale 0→1` spring), flaps rotate ±118deg on burst.
- Order: p0/p2 z-order via render order (RN has no translateZ stacking); verify on device that the folded panels render above p1 on Android (may need `zIndex` swap at the 90deg midpoint via `useAnimatedStyle`).
- Timing constants copied from web: fold 760, box 620, closed ≥700 + hold, lift 340, fly 780; reveal drop 760, burst 1150, unfold 820, AWAY 110 px.

## Doc findings (checked Dec 12 2026)
- **Reanimated 4.7.1** (installed, New Architecture only). From 3.x → 4: `runOnJS` → `scheduleOnRN(fn, ...args)` (from `react-native-worklets`, args in same call); `runOnUI` → `scheduleOnUI`; `useAnimatedGestureHandler` and `useWorkletCallback` removed; `combineTransition` removed; Babel plugin is now `react-native-worklets/plugin` (babel-preset-expo adds it automatically when worklets is installed); `withSpring` `restDisplacementThreshold`/`restSpeedThreshold` → `energyThreshold`, `duration` is perceptual (real ≈1.5×), new default configs (old as `Reanimated3DefaultSpringConfig`). `useSharedValue, useAnimatedStyle, withTiming, withSpring, withSequence, withDelay, withRepeat, Easing, useReducedMotion, FadeIn*/layout animations, Keyframe` all still exported (checked `src/index.ts` of 4.7.1). New in 4: CSS-style `animationName` keyframes on `Animated.View` (could port `kd-ob-drop` directly; not needed). withSpring config: `stiffness/damping/mass` or `duration/dampingRatio` (don't mix), `reduceMotion: ReduceMotion.System` default.
  - https://docs.swmansion.com/react-native-reanimated/docs/guides/migration-from-3.x/
  - https://docs.swmansion.com/react-native-reanimated/docs/animations/withSpring/
  - https://docs.swmansion.com/react-native-reanimated/docs/css-animations/animation-name/
- **Gesture Handler 3.5.1** (installed): new hook API. `Gesture.Pan()` builder is still exported but typed `LegacyPanGesture` → use `usePanGesture({...config})`. Callback renames: `onStart` → `onActivate`, `onEnd` → `onDeactivate`, `onFinalize` kept (has `canceled`). Event: `translationX/Y`, `velocityX/Y`. Hooks and builder can't be mixed on one detector. `GestureDetector` calls `useEnsureGestureHandlerRootView()` → needs a `GestureHandlerRootView` ancestor; `_layout.tsx` has none → wrap locally in GiftReveal. Config has `runOnJS?: boolean` and `disableReanimated?`.
  - https://docs.swmansion.com/react-native-gesture-handler/docs/guides/upgrading-to-3/
  - https://docs.swmansion.com/react-native-gesture-handler/docs/gestures/use-pan-gesture
- **react-native-svg 15.16.0**: `Svg, Path, Circle` as already used in `Slip.tsx`; Reanimated can animate SVG components (CSS-animation docs) but the bow only needs its wrapping `Animated.View` scaled.
- **expo-haptics 58.0.8**: `impactAsync(ImpactFeedbackStyle)`, `notificationAsync(NotificationFeedbackType)`, `selectionAsync()`, `performAndroidHapticsAsync(AndroidHaptics)` (checked `build/Haptics.d.ts`).
- **expo-router 58.0.35**: hash is a special search param `#`: `useLocalSearchParams<{'#': string}>()`, `router.push('/gift/open#…')`. Installed source (`build/fork/getStateFromPath-forks.js`) sets `params['#'] = hash.slice(1)` raw (not URI-decoded) → `parseGiftLink` decoding stays correct.
  - https://docs.expo.dev/router/reference/url-parameters/
- RN 0.88 transforms: `perspective`, `rotateX`, `transformOrigin`, `backfaceVisibility` supported (used for fold); verify Android backface behaviour on device.

## Implementation plan (files I will create/edit)
Create:
- `mobile/src/components/gift/GiftNote.tsx`: `GiftDraft`, `NoteFace` (editable rows), `Note` (3 panels, fold driven by a shared value prop), `BoxParts` (back/front/lid/flaps/ribbon), `Bow` (svg), `BITS` + `Confetti`.
- `mobile/src/components/gift/GiftWrap.tsx`: send form + phase machine (`note→fold→box→closed(hold)→lift→fly→done`) + `OnItsWay`.
- `mobile/src/components/gift/GiftReveal.tsx`: `drop→wait→burst→unfold→card`, money state, drag-away pan, local `GestureHandlerRootView`.
- `mobile/src/components/gift/GiftLinkSlip.tsx`: not-ready/gone/own/bad-link slip on `receipt/Slip` parts.
Replace:
- `mobile/src/app/gift/index.tsx`: list (for you / sent), GiftCard, GiftLinkCard, NewGift wiring (`resolveName`, `createEscrow`, `createGiftLink`, note POST), open → GiftReveal.
- `mobile/src/app/gift/open.tsx`: hash param → parse/read → GiftReveal or GiftLinkSlip.
Test: `mobile/test/gifts.test.ts`: `parseGiftLink` (good / no key / bad `%` message / `&m=`), date preset → unlockAt (09:00 local), only if pure helpers are extracted; otherwise skip (lib already covered by its owner).
Verify: `pnpm tsc --noEmit`, `pnpm lint:check`, then on device: send name gift (In 2 min) → open from recipient wallet; send link → open `kin://gift/open#…` via `adb shell am start -d`.

## Shared-file changes needed (main agent)
1. `mobile/package.json` (+ lockfile): add direct deps `react-native-reanimated@4.7.1`, `react-native-worklets@0.13.0`, `react-native-gesture-handler@3.5.1` (`npx expo install …`). Already natively linked, so no rebuild expected; confirm Metro resolves. Else I use RN `Animated` + `PanResponder`.
2. `mobile/src/lib/links/scan.ts`: add `"/gift/open"` to `KIN_PATHS`; `mobile/src/app/scan.tsx`: route `path.startsWith('/gift/open')` → `router.replace(path)` (so scanned/pasted gift links open in app).
3. Optional: Android App Links for `https://getkin.space/gift/open` (`app.json` `android.intentFilters` autoVerify + `/.well-known/assetlinks.json` on web) so tapped WhatsApp links open the app.
4. Optional (server): add `/api/gift-notes` to `TOKEN_POSTS` (client + `app/src/lib/server/graph.ts`) to drop the second wallet prompt after sending a name gift. Security trade-off: token writes; route already checks sender onchain.
