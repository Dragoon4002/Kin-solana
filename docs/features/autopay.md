# Autopay (mobile)

Owner: Autopay feature agent. Scope: `mobile/` native Android screens. Status: research done, not built.

## Purpose
Pay someone a fixed amount every week/month (rent, school fees, help for home) without remembering to. Payer sets it once; payee collects each payment as it falls due; payer can stop any time and get the unpaid rest back.

## How the onchain mandate works (`solana/programs/kin/src/mandate.rs`)
- **Prefunded escrow, NOT an SPL approve/delegate.** `mandate_create` transfers `amount * periods` USDC from payer ATA into a vault ATA owned by the `Mandate` PDA (seeds `["mandate", payer, id_le_u64]`). So there is no "revoked approval" case and no allowance that can silently run dry.
- Account: `payer, payee, mint, id, amount, period (secs), start, periods, paid, bump`.
- Period math: payment k (1..=periods) is due at `start + k*period`. `due(now) = min(floor((now-start)/period), periods) - paid` (0 if `now < start`). First payment = one full period after start (start = now at create).
- `mandate_collect` (**permissionless**): pays all due payments to payee ATA; `NothingDue` (6010) if 0. On the last payment it sweeps the vault, closes vault + mandate (rent → payer). Account then disappears.
- `mandate_cancel` (payer only): due-but-uncollected → payee, rest → payer, closes everything. Account disappears.
- Create guards: amount>0 && periods>0 (6001), period>0 && start>=0 (6002), payee != payer (6007), overflow (6011).
- Events: `MandateCreated`, `MandateCollected`, `MandateCancelled` (already parsed in `mobile/src/lib/chain/programs.ts`).

## Existing mobile pieces (reuse, no changes needed)
- `mobile/src/lib/chain/mandates.ts`: `Mandate` type, `getMandate(id)` (throws when closed), `listMandates(me)` (scan payer@8 / payee@40, newest first), `dueCount(m, t)`, `isDone`, `nextDue`, `DAY`, `EVERY` (Weekly / Monthly / Demo 5 min), `unitOf`.
- `mobile/src/lib/chain/tx.ts`: `createMandate(payee, amount, periodSecs, periods, start=now) → {sig, id}`, `collectMandate(id)` (creates payee ATA if missing), `cancelMandate(id)` (same). All go through `sendIxs` in `account.ts` (build → simulate → MWA `signTransactions` → Kin sends → poll confirm).
- `mobile/src/lib/chain/ixs.ts`: `mandateCreateIx / mandateCollectIx / mandateCancelIx` (pure builders).
- `mobile/src/lib/chain/errors.ts`: `humanError` already maps 6001/6002/6007/6010/6011, token code 1 → "Not enough in your balance.", fee errors → NEED_SOL, wallet reject → "Cancelled. Nothing was sent."
- UI: `components/programs/kit.tsx` (`ListScreen, Pad, MoneyInput, Choice, EmptyState, Loading, Done, WhoAvatar, useWho, useMe, useNow, useAction, dateLabel`), `components/ui.tsx` (`Screen, Band, Row, Chip, Card, Amount, Button, Field, ErrorText, Sheet, Delivered, Countdown, CoinGeckoNote`), `components/people/PersonPicker.tsx` (`PersonPicker`, `Person`), `lib/social/contacts.ts` `recordPayment`, `lib/rates` `useRates`.
- Explore tile `/autopay` (icon `schedule`) already exists in `(tabs)/explore.tsx`. Placeholders at `mobile/src/app/autopay/index.tsx` and `[id].tsx` to replace.

## User flow
1. Explore → Autopay list: sections "You pay" / "You get"; row = avatar, @name, chip (Finished / Ready to collect / "Next <date>"), amount + "every month". Pull to refresh. Empty state. Footer "Set up Autopay".
2. New Autopay (inline state like allowance): PersonPicker "Who gets paid?", MoneyInput "How much each time?", Choice "How often?" (EVERY), Field "How many times?" (digits, 1–120), summary Card "Set aside today" = each × n + sentence. Footer "Start Autopay" → `createMandate` → `recordPayment(to, total)` → `router.replace('/autopay/<id>')`.
3. Detail `/autopay/[id]`: chip (Ready to collect / On schedule), big amount, "every month · k of n paid", Countdown to `nextDue` when not ready (useNow(1000)). Details rows: other party, next payment date, last payment date (`start + periods*period`), "Still held for this" = amount × (periods − paid). Refetch every ~8s.
   - Payee + ready>0 → "Collect <amount×ready>" → `collectMandate`. If that was the final payment (paid+ready == periods) → closed screen (`Delivered`), else Done note + refetch.
   - Payer, not done → ghost "Stop Autopay" → Sheet with split (keep = amount×dueCount, back = amount×(periods−paid) − keep) → `cancelMandate` → closed screen "Stopped. X is back in your balance."; `recordPayment(payee, keep)` if keep>0.

## Edge cases
- **Not due yet**: no Collect button; Countdown shown. If a stale screen fires collect anyway → 6010 "Nothing to collect yet. Check back soon."
- **Finished / cancelled**: account is closed, `getMandate` throws → detail shows "We couldn't find this Autopay." Handle in-flow with a local `closed` message (allowance pattern) so the user sees success, not an error. (Web has this bug: after final collect it reloads a closed account.)
- **Low balance on create**: simulation fails with token code 1 → "Not enough in your balance." (shown before the wallet opens). Missing SOL for fee/rent → NEED_SOL copy. Create needs rent for mandate + vault accounts (~0.004 SOL); payer pays.
- **Payer has no USDC account**: Anchor AccountNotInitialized (3012) → generic "Couldn't finish that." Acceptable; balance would be 0 anyway. Optional: map 3012 → NOT_ENOUGH (shared file, ask main agent).
- **Revoked approval**: N/A, no delegate (prefunded).
- **Self as payee**: guard client-side ("That's you. Pick someone else.") before program 6007.
- **Payee ATA missing**: `collectMandate`/`cancelMandate` add idempotent create; caller pays the small deposit.
- **Frozen USDC account** (Circle freeze): collect/cancel would fail forever — known repo gap, not fixable in UI.
- **Payer collecting**: program allows anyone to collect; v1 shows Collect only to payee (matches web). Skipped.
- Account mismatch: non-party opening a link → "We couldn't find this Autopay."

## Copy (crypto words allowed, but keep web tone)
- List sub: "Paid automatically every week or month. Set it once, stop any time."
- Empty: "No Autopay yet" / "Rent, school fees, help for home. Set it once and forget it."
- Summary: "Pay @name $X every month, N times. The first one is ready in a month. Stop any time and get the rest back."
- Chips: "Ready to collect", "On schedule", "Finished". Detail sub: "Gets paid by you" / "Pays you automatically".
- Stop sheet: "Stop this Autopay?" / "They still get $K already due. You get $B back, right away." / "Stop and get $B back" / "Keep it going".
- Success: "$X added to your balance" ; final: "$X added. This Autopay is all paid." ; stop: "Stopped. $B is back in your balance."

## Doc findings (checked 2026-12-12)
- Installed = latest on npm: `@solana/kit` 8.6.0, `@solana-program/token` 0.18.0, `@wallet-ui/react-native-kit` 4.4.2, `expo-notifications` 58.1.11 (SDK 58), `expo-router` 58.0.35. Source: registry.npmjs.org dist-tags.
- `@solana/kit` 8.6.0: `createTransactionMessage`, `setTransactionMessageFeePayerSigner`, `setTransactionMessageLifetimeUsingBlockhash`, `appendTransactionMessageInstructions`, `partiallySignTransactionMessageWithSigners`, `getSolanaErrorFromTransactionError` have no `@deprecated` tag in installed type defs. Kit README now also promotes `createClient().use(...)` plugin clients (https://github.com/anza-xyz/kit). Not needed; `sendIxs` stays.
- `@wallet-ui/react-native-kit` 4.4.2: `useMobileWallet().signTransactions(tx)` and `signAndSendTransactions(tx, minContextSlot)` both in `dist/types/use-mobile-wallet.d.ts`. README pushes a `mobileWallet()` Kit plugin whose executor uses `signAndSendTransactions`; Kin deliberately uses sign-only + own send (Fake Wallet never submits). No change.
- `@solana-program/token` 0.18.0: `getCreateAssociatedTokenIdempotentInstructionAsync`, `fetchMaybeToken` present (used by `tx.ts`). Mandate does not use approve/delegate, so `getApproveInstruction` not needed.
- `expo-notifications` 58 (https://docs.expo.dev/versions/latest/sdk/notifications/): local reminder = `scheduleNotificationAsync({ content, trigger: { type: SchedulableTriggerInputTypes.DATE, date, channelId } })`, returns id; `cancelScheduledNotificationAsync(id)`. Exact timing on Android 12+ needs `SCHEDULE_EXACT_ALARM` (denied by default on 14+); without it delivery is approximate (fine for "ready to collect"). Use typed trigger, not bare `{seconds}`.

## Implementation plan
Files I will edit (only these):
1. `mobile/src/app/autopay/index.tsx` — replace placeholder: list (useQuery `['mandates', me]` → `listMandates`) + `NewAutopay` form. Pattern = `allowance/index.tsx`.
2. `mobile/src/app/autopay/[id].tsx` — replace placeholder: detail + Actions (collect/stop sheet) + closed state. Pattern = `allowance/[id].tsx`.

No changes to `lib/chain/*`, `ui.tsx`, `kit.tsx` needed. `timeLeft` not ported; `Countdown` from ui.tsx covers it.

Skipped (v1): local "ready to collect" reminder via expo-notifications (would need a scheduled-id store + new channel; add if demo wants it — one `scheduleNotificationAsync` on detail for payee, bestEffort, no new permission). Payer-side collect. History list via `accountEvents` (not exported).

Optional shared-file change (main agent decides): `mobile/src/lib/chain/errors.ts` map Anchor 3012 AccountNotInitialized → "Not enough in your balance." Also stale comment in `(tabs)/explore.tsx` line 9 lists autopay as web-only.

Verify: `cd mobile && npx tsc --noEmit && pnpm lint:check`; on device with devnet: create (Demo: 5 min, 2 times), wait, collect from payee wallet, final collect closes, cancel path splits correctly.
