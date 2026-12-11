# Chores (mobile) — feature doc

Owner: chores agent. Status: Phase 1 research done, no code written yet.

## Purpose
A parent sets aside a reward for a chore ("Dishes · $5"). The kid sees it, does it and taps "I did it!". The parent checks it and pays. If nobody acts within 30 days, the parent takes the money back.

## How it works on chain (already deployed, no program change)
One escrow (`solana/programs/kin/src/escrow.rs`) per chore, created with:
- `to = kid`
- `approver = parent`
- `unlockAt = CHORE_MARK (1)`: this is how a chore is recognised (`kindOf` in `programs.ts`)
- `expiresAt = expiryAfter(now)`, which is now + 30 days

Lifecycle:
- **pay**: `escrow_approve` (approver signs), then `escrow_release` (anyone can send it once approved and not expired). Release closes the escrow account.
- **refund**: `escrow_refund` (the sender, after expiry).
- **reject**: `escrow_reject` (the approver at any time before approval, which is the "cancel now" path). The web app does not use it, and mobile `tx.ts` has no wrapper for it.
- **Settled chores disappear.** Release, refund and reject all close the account. `Escrow.settled` is always `false`, and `getEscrow` throws once the chore is paid. So the web "Paid" section and the "You've earned" total are always empty/0.

## Findings in the web app (`app/src/app/chores/*`, `app/src/components/programs/chores.tsx`)
- **There is no "kid marks done".** `listEscrows().pinged` is always an empty Map, as the comment in `chores.tsx` says ("program has no ping"). The kid's row only ever shows "Waiting for OK", and the parent can pay at any time. The "I did it!" copy is aspirational.
- **No push notifications for chores.** The web only shares a link (`/chores?c=<id>&t=<title>&d=<due>`) through `navigator.share`.
- **No photo proof.** expo-camera and expo-image-picker are not needed.
- **Titles and due dates are not on chain.** `POST /api/chores {id,title,due}` (only the funder, checked on chain) and `GET /api/chores?ids=` (the caller must be from or to), stored as a Neo4j `Chore` node. Each phone also keeps a `kin.chore.<id>` copy in localStorage.
- The step logic (`useChore`):
  - settled → Paid / Taken back
  - parent and expired → "Take it back" (refund)
  - parent → "Looks good — pay" (approve if needed, then release, then `recordPayment`)
  - kid → "Waiting for OK"
  - otherwise "Time's up"
- **Two wallet prompts to pay** (approve, then release). This is a known gap in CLAUDE.md.

## User flow (mobile)
1. **Parent posts a chore.**
   - Explore → Chores → "Post a chore" → `PersonPicker` "Who's doing it?"
   - Title (≤40 characters, quick-pick idea chips) → `MoneyInput` "Reward" → `Choice` Due (Today / Tomorrow / This week)
   - `createEscrow` (1 prompt) → `api POST /api/chores` → Delivered screen with "Tell @kid" (RN `Share.share`, the link `https://getkin.space/chores?c=…`) and "Done".
   - Self-pick is blocked ("Pick someone else to do it.").
2. **Kid** opens Chores and sees "To do" rows: title, amount, "From @parent · due tomorrow" and an **"I did it!"** button. This is new and depends on server change S1. Without it the row shows "Waiting for OK".
3. **Parent** gets a push "@kid did 'Dishes'" (S1). Tapping it opens `/chores/<id>`, where the row is in "Done — check it". "Looks good — pay" runs approve and release (one prompt if T1 lands, otherwise two). Then a Delivered "Paid @kid $5" screen, and the list refetches. The paid chore vanishes from the list.
4. **Expiry**: after 30 days the parent sees "Take it back", which calls `refundEscrow`. The kid sees "Time's up".
5. **Detail `/chores/[id]`**:
   - Kinko/avatar, title, amount and status chip
   - Details: who, due, "Held safely until"
   - Progress: Posted → Done → Paid
   - A single action button
   - If the account is gone (paid or refunded) → "This chore is finished." rather than an error

## Data and methods (exact)
| Need | Function | File |
|---|---|---|
| list my chores | `listEscrows(me, "chore")` → `{escrows}` | `mobile/src/lib/chain/programs.ts` |
| helpers | `CHORE_MARK`, `expiryAfter`, `nowSec`, `same`, `canRelease`, `type Escrow` | same file |
| post | `createEscrow({amount, to: kid, approver: me, unlockAt: CHORE_MARK, expiresAt: expiryAfter(nowSec())})` | `mobile/src/lib/chain/tx.ts` |
| pay | `approveEscrow(id)` then `releaseEscrow(id)` (or `approveAndRelease`, see T1) | same file |
| take back | `refundEscrow(id)` | same file |
| labels | `api('/api/chores', 'POST'/'GET')`, plus `cleanTitle` / `cleanDue` | `mobile/src/lib/social/contacts.ts`, `mobile/src/lib/social/choreMeta.ts` |
| paid edge | `recordPayment(kid, amount)` | `contacts.ts` |
| push token | `getPushToken()` then `api('/api/push/subscribe','POST',{kind:'expo',token})` | `mobile/src/lib/push.ts`. Today only `rates.tsx` gets a token, and nothing subscribes it for general alerts. |
| UI | `ListScreen, Pad, MoneyInput, Choice, EmptyState, Loading, WhoAvatar, useWho, useMe, useNow, useAction, dateLabel` | `mobile/src/components/programs/kit.tsx` |
| UI | `Screen, Band, Row, Button, Chip, Amount, Field, ErrorText, Delivered, IconTile, Card` | `mobile/src/components/ui.tsx` (icons `chores, check, post, payout, takeBack, schedule, pending, safe` exist) |
| pick kid | `PersonPicker({label:"Who's doing it?", onPick})` | `mobile/src/components/people/PersonPicker.tsx` |
| data fetch | `useQuery({queryKey:['chores',me], refetchInterval: 15_000})` (matches `activity.tsx`; replaces web `usePoll`) | `@tanstack/react-query` |

## Edge cases
- Kid has no USDC account: `releaseEscrow` already creates it (`ensureUsdcAccount`), and the parent pays the rent.
- Release after expiry fails (6005). Show the refund button instead (`useNow` re-check).
- Paying an already-approved chore: skip approve (`if (!e.approved)`).
- The escrow is gone mid-view (`getEscrow` throws) → finished state, not an error.
- Parent's balance is too low → `humanError` (`errors.ts` covers this, via `useAction`).
- A title with control characters or >40 chars → `cleanTitle`. If the API is down, fall back to the local copy, then "A chore".
- The parent is also a kid in other chores → the screen shows both sections. The headline total is "Held for chores" (the sum of the parent's open chores) or "Waiting for you" (the kid's open chores). There is no earned total, because settled chores vanish.
- The kid taps "I did it!" twice → the server is idempotent (`SET c.doneAt` only if null) and rate-limited.
- Push off, or no EAS projectId → `getPushToken` returns null. The flow still works because the parent sees "Done" by polling.
- Remote push does not work in Expo Go on Android (SDK 53+). It needs a dev build, which this project already uses (`expo-dev-client`).

## Copy (crypto words allowed, but keep the web's tone)
- Empty state: "No chores yet" / "Post a chore with a reward. They tap 'I did it!', you check and pay."
- Bands: "Done — check it", "To do"
- Buttons: "Post a chore", "Post chore · $5.00", "I did it!", "Looks good — pay", "Take it back", "Tell @kid"
- Chips: "Waiting for OK", "Time's up", "Paid", "Taken back"
- Posted: "Chore posted" / "$5.00 is held safely. @kid gets it when you OK their 'Dishes'."
- Push (S1): title "@kid did a chore", body "'Dishes' is done — check it and pay $5.00", url `/chores/<id>`
- Push on post (S1): title "New chore from @parent", body "'Dishes' — earn $5.00", url `/chores/<id>`

## Doc findings (installed versions are from `mobile/node_modules`)
- **expo-notifications 58.1.11** (SDK 58), checked against https://docs.expo.dev/versions/latest/sdk/notifications/ (v58.0.0 page):
  - `getExpoPushTokenAsync({projectId})`: projectId is optional and falls back to the easConfig/extra projectId. It rejects without one (`ERR_NOTIFICATIONS_NO_EXPERIENCE_ID`), so wrap it in try/catch. `push.ts` already does.
  - `setNotificationHandler`: `shouldShowAlert` is **deprecated**. Use `shouldShowBanner`/`shouldShowList`, which `push.ts` already does.
  - `useLastNotificationResponse()` is current. `getLastNotificationResponse()`/`clearLastNotificationResponse()` (the sync versions) are deprecated in favour of the `*Async` ones.
  - On Android 13+, `setNotificationChannelAsync` must be called before requesting the token. `push.ts` does this.
  - Remote push is not available in Expo Go on Android (SDK 53+); it needs a dev build.
  - No code changes are needed in `push.ts`.
- **@wallet-ui/react-native-kit 4.4.2**: chores never touches it directly. All writes go through `tx.ts` → `account.ts` `sendIxs` (simulate → `wallet().signTransactions` → our RPC `sendTransaction` → poll status). `signMessages` is used for API auth. The GitHub README path 404'd. I took the API from the installed package and `account.ts`.
- **@solana/kit 8.6.0**: chores only uses the `Address` type through the existing libs. No new kit calls are planned.
- **expo-router 58.0.35**: file routes `app/chores/index.tsx` and `app/chores/[id].tsx` (with `useLocalSearchParams`) already exist as placeholders and are linked from `explore.tsx`. Push `data.url` `/chores/<id>` routes through `usePushRouting`.
- expo-camera and expo-image-picker are not needed (the web has no photo proof).

## Implementation plan
**I will create or edit (chores-owned files only):**
1. `mobile/src/app/chores/index.tsx`: replace the placeholder with the list, the `NewChore` form and the Delivered/share screen.
2. `mobile/src/app/chores/[id].tsx`: replace the placeholder with the detail screen.
3. `mobile/src/components/programs/chores.tsx` (new): a port of the web `chores.tsx`, with `useChoreMeta` (react-query over `/api/chores` plus a local copy), `saveChoreMeta`, `dueLabel`, `useChore` (step, `act`, `markDone`). It is shared by both screens, so there are 2 callers.
4. `mobile/src/lib/social/choreMeta.ts`: no change; it is reused as is.

**I need the main agent to make these shared-file changes:**
- **S1, server `app/src/app/api/chores/route.ts`** (unblocks "kid marks done" and pushes):
  - Add `POST {action:"done", id}`. It checks on chain that `e.to === me && e.kind === "chore"`, then runs `SET c.doneAt = coalesce(c.doneAt, timestamp())` and `notify(e.from, {title, body, url:"/chores/"+id})`. It is rate-limited like the existing POST.
  - The existing create POST also calls `notify(e.to, "New chore…")`.
  - `GET` also returns `doneAt`.
  - Mobile uses `doneAt > 0` as `done`. Web `chores.tsx` can switch from `pinged` to it later.
- **T1, `mobile/src/lib/chain/tx.ts`** (optional but recommended): add `approveAndRelease(id)`, which sends `[approveIx, ...ensureUsdcAccount(to).ix, releaseIx]` in **one** transaction. That means one wallet prompt, which fixes the known "two wallet prompts" gap. It works because both instructions run in order within the same transaction. The fallback is two calls.
- **P1 (optional)**: register the device for push app-wide, for example after sign-in. Today only rate alerts call `getPushToken`, and nothing calls `/api/push/subscribe` with `kind:'expo'`. Without that, the parent gets no "chore done" push. I can do it inside the chores screens (subscribe when someone posts or opens a chore) with no shared-file change, but app-wide is better.
- **Scan (optional)**: `mobile/src/app/scan.tsx:42` rejects `/chores` links ("not on mobile yet"). Once chores ships it could route `/chores?c=…` to `/chores/<c>`.

**Not doing**: photo proof, `escrow_reject` "cancel now" (the web doesn't have it either), paid history (needs the indexer or activity events).

**Verify**: `pnpm tsc --noEmit && pnpm lint:check` in `mobile/`, then the full flow on a devnet device with two wallets: post → done → pay, plus the expiry path checked by reasoning.
