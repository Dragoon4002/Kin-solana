# Kin — Claude guide

Consumer money app on **Solana** (devnet). Entering Long Tail hackathon, Solana Mobile × CoinGecko track: **native Android app (`mobile/`, Expo + MWA) is the entry**; PWA (`app/`) = backend + web companion. Track rules: `docs/SUBMISSION.md`.

## Read first
- `README.md` — features, setup
- `docs/ARCHITECTURE.md` — Solana program + app layout
- `tasks/todo.md`, `tasks/lessons.md`

## Layout
- `solana/` — Anchor 1.1.2 workspace; program `kin` (`programs/kin/src`: names, escrow, stream, pot, circle, mandate, util). Tests: LiteSVM in `programs/kin/tests`
- `app/` — Next.js 16 App Router, React 19, Tailwind 4, `@solana/kit` + wallet connect. Generated program client in `app/src/lib/solana/generated` (never hand-edit)
- `mobile/` — Expo app from `npx solana-mobile@latest create -t expo-kit-anchor`, Mobile Wallet Adapter (@wallet-ui/react-native-kit), Uniwind. `src/lib` = port of app/src/lib (`account.ts` = MWA bridge, rest near-verbatim); generated client copied via `pnpm sync:client` (never hand-edit). Run: `ANDROID_HOME=~/Android/sdk pnpm android`
- `.local/` — parked code and archived docs (gitignored, reference only)

## Commands
```sh
export PATH=$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$PATH
cd solana && cargo build-sbf && cargo test -p kin   # tests load the v0 .so (LiteSVM 0.10 cant load v3)
cd solana && cargo build-sbf --arch v3 --sbf-out-dir target/deploy-v3   # deploy build: devnet rejects v0 (SIMD-0500)
cd app && pnpm gen:client                               # after any IDL change
cd app && pnpm dev | pnpm build | pnpm lint | pnpm check
```
Anchor CLI 1.1.2 (1.2.2 doesn't compile on rustc 1.91). Crates pinned `=1.1.2`. `rm -rf` is blocked by a hook.

## Hard rules
1. **Wallet connect only**: Mobile Wallet Adapter in `mobile/`, wallet-standard in `app/src/lib/chain/account.ts`. No stored keys, no custody server.
2. **No relayer yet.** User signs and pays own SOL fee. Every write = `lib/chain/tx.ts` action (simulate → sign → send → confirm). Low-balance errors map to human copy.
3. **Human errors, local money.** Every error mapped in `lib/chain/errors.ts` (program error codes 6000+). Money shown as local currency, 2 decimals. Crypto words (token, wallet, SOL, USDC…) are allowed in UI.
4. **Token = USDC (6 dec), classic SPL Token only.** Devnet mint `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU` (Circle faucet). Program is mint-agnostic; Kin features use USDC, generic Send + NFT gallery handle any SPL token/NFT.
5. **Program: no admin, no upgrade authority after deploy**, checked math, `transfer_checked`, PDA-owned ATA vaults, event per state change, a LiteSVM test per money-moving branch + negative cases. Program keypair at `solana/target/deploy/kin-keypair.json` (gitignored, back it up).
6. IDs in app = base58 strings (case-sensitive; never lowercase).
7. `RELAYER`/server secrets server-only, never `NEXT_PUBLIC_`. Never commit `.env`.
8. `references/` = user's CONFIDENTIAL screenshots (gitignored). Never commit/publish/upload/quote.
9. **CoinGecko key server-only**: app calls `app/src/app/api/cg/*` proxy; `COINGECKO_API_KEY` never in APK, `NEXT_PUBLIC_`, or repo. "Data by CoinGecko" wherever its data shows.
10. No wrapped web app (PWA/Bubblewrap/webshell) as the Android entry — track rejects it.
11. Passkeys and on/off ramps removed on purpose; don't reintroduce without asking.

## Known gaps
Frozen-USDC-account lockups and open circle joining (see audit notes in git log); devnet program live (`8BS7dSf31zsGmfFAtoW9JFNPxuYQEL86Paxa5A9iW4wY`, v3 build) but upgrade authority still held by CLI key `Hbse…zCM6Q` (burn after final deploy); two wallet prompts for approve+release.

## Agents/skills (`.claude/`)
`kin-frontend`, `pitch-writer`, `kin-copy` apply. Use `solana-dev` skill + `blockchain-developer` agent for the program.

## Workflow
Plan in `tasks/todo.md`; after user correction → `tasks/lessons.md`. Verify: `cargo test`, `pnpm lint && pnpm build`, flow clicked with a real wallet on devnet for UI work. Repo has no remote until the user supplies one; push one feature at a time.
