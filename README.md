# Kin

Crypto made family-friendly. Say "crypto" at a family dinner and someone says "scam"; Kin introduces it through things families already do with money. Send dollars (USDC) to `@mum` like a message and see them in your local currency. Set up money with family rules: allowances that stream by the second, dated gifts, chores, family pots, savings circles, red packets. Learn trading with pretend money on live CoinGecko prices before touching real money. Every action is signed in your own wallet through Mobile Wallet Adapter; Kin holds no keys.

- **Entry: native Android app** (`mobile/`, Expo + Mobile Wallet Adapter).
- `app/` (Next.js) is the backend (CoinGecko proxy, contacts, requests, push) and a web companion. It is not the Android entry.

Entered in the Long Tail hackathon, **Solana Mobile × CoinGecko** track.

## Links
| What | Where |
|---|---|
| Program (Solana devnet) | `8BS7dSf31zsGmfFAtoW9JFNPxuYQEL86Paxa5A9iW4wY` · [Explorer](https://explorer.solana.com/address/8BS7dSf31zsGmfFAtoW9JFNPxuYQEL86Paxa5A9iW4wY?cluster=devnet) |
| Android APK | [kin-v1.0.0-arm64.apk](https://github.com/Dragoon4002/Kin-solana/releases/download/v1.0.0/kin-v1.0.0-arm64.apk) (55 MB) |
| Demo video | TODO |

## Features
Kin's own money features run on **devnet USDC** through the `kin` program. Trading pages that move real money run on **Solana mainnet** via Jupiter.

**Everyday money (devnet)**
| Feature | Screen | How |
|---|---|---|
| Home: balance in local currency, Explore / Kin / Trade cards, Send / Receive / Swap, drawer with Activity + People | `(tabs)/home` | Live CoinGecko FX |
| Send to `@name`, account, or pay link → receipt ("Delivered in Xs", Verify on explorer) | `send`, `receipt/[sig]` | USDC `transfer_checked`; `@names` from program `names` |
| Request money (person or pay-me link/QR) | `request`, `requests` | Backend request list; paying opens Send |
| People + chat: contacts, chat per person, coin button → Send / Request | `(tabs)/contacts`, `messages` | Backend (Neo4j), signed read session |
| Notifications (incl. "Set alerts" → price alerts) | `inbox` | Backend inbox + Expo push |
| Scan to pay | `scan` | Camera reads a Kin or Solana Pay code, or a claim link |
| Receive (my QR + share link) | `receive` | Solana Pay code |
| Spends (month chart) | `spends` | From your activity |
| Your money: total + where it sits (wallet, jars, pots, allowances, circles, gifts, autopay), then every devnet and mainnet token | `tokens` (tap the Home balance) | Reads all program accounts you are part of; mainnet tokens priced by CoinGecko |
| Get test money: 1-tap devnet SOL airdrop + Circle USDC faucet link | `test-money` | Devnet only |

**Money that behaves (devnet, `kin` program)**
| Feature | Screen | Program module |
|---|---|---|
| Allowance: streams by the second, payee withdraws, payer can cancel | `allowance` | `stream` |
| Jars: save toward a goal, pays out to you at the goal | `jars` | `pot` (you as sole beneficiary) |
| Family pot: up to 5 people, chip in, auto-split when full, invite link | `pot` | `pot` |
| Gifts: to `@name` or as a link, opens on a date, sender can take back | `gift` | `escrow` |
| Chores: parent funds, kid marks done, parent approves and pays in one prompt | `chores` | `escrow` (approver) |
| Savings circles: deposits, rounds, defaulters slashed, join link | `circle` | `circle` |
| Autopay: prefunded recurring payment, collect, stop anytime | `autopay` | `mandate` |
| Red packets: split money into shares behind one link, unopened shares come back after a day | `packet` | `escrow` (claim links) |
| Birthdays: reminders + group gift (pot) that opens on the day | `birthdays` | `pot` + `escrow` |
| Trips: who paid what, settle up | `trips` | Backend ledger; settling = normal sends |
| Shareable win cards as Solana Blinks: a `/c` link unfurls as a card; pot/pay cards carry Chip in / Send buttons | share sheets (pot, jars, alerts, celebrations) | `app/src/app/c`, `actions.json`, `api/actions/c` (unsigned devnet tx, signer's own wallet) |

**Rates and markets (CoinGecko)**
| Feature | Screen | Network |
|---|---|---|
| Live local-currency balance (INR, PHP, MXN, NGN, AED, GBP, EUR) | every money screen | — |
| Price alerts: pick one of 10 tokens (BTC, ETH, SOL, JUP, BONK, WIF, JTO, PYTH, RAY, RENDER), above/below a USD price → one-shot push | `rates` (Notifications → Set alerts) | — |
| Practice spot: $10,000 paper money, 8 Solana coins, charts, P/L, kept on device | `practice` | none (no signing) |
| Practice perps: long/short 2–20x on live futures prices (CoinGecko /derivatives), live P/L, liquidation, close; same paper cash | `perps` | none (no signing) |

## How Solana Mobile is used
- `mobile/` was created from the official template: `npx solana-mobile@latest create -t expo-kit-anchor`.
- **Mobile Wallet Adapter** (`@wallet-ui/react-native-kit`) for connect: `authorize` on Continue / "I already have Kin". The first time People, Messages, Requests or alerts load, the wallet signs one `Kin session <address> <time>` message; the backend verifies it and returns a read token (180 days, no more prompts for reads).
- **Every write is signed through MWA** (`sendIxs` in `mobile/src/lib/chain/account.ts`, actions in `mobile/src/lib/chain/tx.ts`): build with the generated program client → simulate (a failing payment never opens the wallet) → wallet `signTransactions` → Kin sends to devnet and confirms. Sign-only (not sign-and-send) so Solana Mobile Fake Wallet works too. Jupiter swaps are signed the same way and sent to mainnet.
- No stored keys and no custody server. The wallet authorization is cached on the device so the app doesn't ask to reconnect on every launch.
- No relayer: the user pays their own SOL fee. Low-balance and program errors map to plain messages (`mobile/src/lib/chain/errors.ts`).
- Phone features: camera QR (`expo-camera`), haptics, native share sheet, Expo push for price alerts and chores.

## How CoinGecko API is used
All calls go through a server-only proxy in `app/src/app/api/cg/*`. `COINGECKO_API_KEY` lives only on the server; it is never in the APK, never `NEXT_PUBLIC_`/`EXPO_PUBLIC_`, never in the repo. Pro/Analyst API by default; `COINGECKO_DEMO=1` switches to a Demo key.

| Proxy route | CoinGecko endpoint | Cache | Used by |
|---|---|---|---|
| `/api/cg/rates` | `/simple/price?ids=usd-coin&vs_currencies=inr,php,mxn,ngn,aed,gbp,eur` | 60 s | Local-currency amounts on Home ("Today: 1 dollar = …") and every money screen (`mobile/src/lib/rates.ts`) |
| `/api/cg/alerts` (GET/POST/DELETE, signed session) | none (stores alerts in Neo4j) | — | `rates`: list / set / remove price alerts |
| `/api/cg/alerts/check` (`Authorization: Bearer $CRON_SECRET`) | `/coins/markets?vs_currency=usd&ids=…` (one call for every watched coin) | 60 s | Crossed alert → one-shot Expo push → tap opens Price alerts, or the alert's optional action (send / gift / buy) pre-filled for the user to sign. Called every 30 min by `.github/workflows/price-alerts.yml` (Render free plan has no cron) |
| `/api/cg/data/*` (allowlist, per-path cache) | `/coins/markets` | 60 s | `practice`, `rates` (live price + token picker), `swap`, `spot`, `tokens` (mainnet token values) |
| | `/coins/{id}/market_chart` | 300 s | `practice/[id]`; `usd-coin` in local currency: `jars/[id]` (dollars vs local), `allowance`, `autopay` (value at set-up vs today), `send` (rate vs 30-day avg), `tokens` (value chart) |
| | `/onchain/networks/solana/trending_pools`, `/new_pools`, `/onchain/search/pools` | 60 s | `trade` (Discover tabs) |
| | `/onchain/networks/solana/pools/{pool}`, `/ohlcv/{tf}`, `/trades` | 30 / 60 / 15 s | `trade/[pool]` |
| | `/onchain/networks/solana/tokens/{mint}/info` | 1 h | `trade/[pool]` safety card |
| | `/onchain/networks/solana/tokens/{mint}/pools` | 300 s | `spot` |
| | `/onchain/wallets/{addr}/balances`, `/pnl` | 30 s | `trade` (your holdings + P/L; Analyst plan) |
| | `/derivatives` | 60 s | `perps` |

Paths outside the allowlist get 404, so the key can't be spent on anything else. There is also `/api/cg/holdings` (`/onchain/networks/solana/tokens/multi`, `/onchain/simple/networks/solana/token_price`), not used by any screen yet.

Backend runs on Render: `https://kin-api-vhn4.onrender.com` (free plan; first call after idle can take ~50 s).

Attribution: "Data by CoinGecko" (`CoinGeckoNote`) on Practice, Price alerts, Trade, Swap, Spot, Perps and Your money; `Screen` adds it to every screen whenever the local currency isn't USD (live FX), and Home shows it on the "1 dollar = …" line; onchain pool/token data also shows "On-chain data provided by GeckoTerminal" (`GeckoTerminalNote`, Trade, Trade pool, Spot, Your money; token safety label), both in `mobile/src/components/ui.tsx`.

## Built from 1 Dec
Built from 10 Dec 2026 (see `git log`):
- **Solana program** `kin` (Anchor) with LiteSVM tests, deployed to devnet.
- **Native Android app** `mobile/` (Expo + MWA, from the official template): Home, Send + receipt, Request, People + chat, Notifications, Your money, every program screen, trading pages.
- **CoinGecko features**: live local-currency balance, token price alerts (push), Your money valuation, practice spot + practice perps (paper money), swap.
- **Solana Blinks**: shareable win cards (`/c` links + `actions.json`) that let anyone chip in to a pot or pay an `@name` from a Blink client.
- Backend (`app/`) moved to Solana and Render; price-alert checker on a GitHub Action.
- Web companion on Solana with wallet connect.

## Architecture
| Path | What |
|---|---|
| `solana/` | Anchor 1.1.2 workspace, program `kin`: `names` (one @handle per wallet), `escrow` (timelock, approver, claim link, refund), `stream` (allowance), `pot` (pots and jars), `circle` (savings circles), `mandate` (autopay). Tests in `programs/kin/tests` |
| `app/` | Next.js 16, React 19, `@solana/kit`. API routes: CoinGecko proxy, contacts/requests/chores (Neo4j), session, push. Web companion UI. Generated program client in `app/src/lib/solana/generated` |
| `mobile/` | Expo app, MWA, Uniwind. `src/lib` mirrors `app/src/lib`; generated client copied with `pnpm sync:client` |

Token: USDC (6 decimals, classic SPL Token). Devnet mint `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU` (Circle faucet). The program is mint-agnostic; the app enforces USDC.

## Setup
Prereqs: Rust (toolchain pinned in `solana/rust-toolchain.toml`), Solana CLI, Anchor CLI 1.1.2, Node + pnpm, Android SDK + emulator or device.

**Program**
```sh
export PATH=$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$PATH
cd solana && cargo build-sbf && cargo test -p kin                               # tests load the v0 .so
cd solana && cargo build-sbf --arch v3 --sbf-out-dir target/deploy-v3           # deploy build (devnet needs v3)
cd app && pnpm gen:client                                                       # after any IDL change
```

**Backend + web**
```sh
cd app && pnpm install && pnpm dev     # create .env.local with the server vars in the table below
pnpm lint && pnpm build
curl -H "Authorization: Bearer $CRON_SECRET" localhost:3000/api/cg/alerts/check   # run the price-alert checker once
```
Deployed backend: Render (`https://kin-api-vhn4.onrender.com`). The alert checker runs from `.github/workflows/price-alerts.yml` (repo secret `CRON_SECRET`); "Run workflow" fires it on demand.

**Android app**
```sh
cd mobile && cp .env.example .env.local && pnpm install
pnpm sync:client                                  # copy the generated program client
ANDROID_HOME=~/Android/sdk pnpm android           # build + run on emulator/device
pnpm test                                         # vitest
```
For local backend on a device/emulator: `adb reverse tcp:3000 tcp:3000` and set `EXPO_PUBLIC_API_URL=http://localhost:3000`.

**Environment variables** (names only; never commit real values)
| App | Variable | Notes |
|---|---|---|
| `mobile/` (public, ships in APK) | `EXPO_PUBLIC_SOLANA_RPC`, `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_WEB_URL`, `EXPO_PUBLIC_MAINNET_RPC` (optional) | No secrets here |
| `app/` server only | `COINGECKO_API_KEY`, `COINGECKO_DEMO` | CoinGecko proxy |
| | `NEO4J_URI`, `NEO4J_USER`, `NEO4J_PASSWORD` | Contacts, requests, alerts (optional in dev) |
| | `SESSION_SECRET`, `CRON_SECRET` | Session tokens, cron auth |
| | `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `PUSHER_APP_ID`, `PUSHER_SECRET` | Web push, realtime |
| | `SOLANA_MAINNET_RPC` (optional) | Holdings route |
| `app/` public | `NEXT_PUBLIC_SOLANA_RPC`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `NEXT_PUBLIC_PUSHER_KEY`, `NEXT_PUBLIC_PUSHER_CLUSTER` | |

## Judge notes
1. Install the APK (link above) on an Android phone or emulator.
2. Install a wallet: **Phantom** or Solana Mobile **Fake Wallet**, on **devnet**. Phantom: Settings → Developer Settings → **Testnet Mode** on, network **Solana Devnet**. With it off, Phantom opens but shows nothing to sign.
3. Kin → **Get started** → first name → **Continue** → approve in the wallet (Mobile Wallet Adapter). Already set up? **I already have Kin**.
4. On "Pick your Kin name", tap **Get test money** first: **Get 1 SOL now** (devnet airdrop; if busy, the faucet page) and **Open USDC faucet** (Circle, pick USDC + Solana Devnet, paste your copied address). Claiming a name is a transaction, so it needs the SOL. Later, Home shows **Add money** while the balance is 0.
5. Pick an `@name` → sign. Home shows your balance in local currency (live CoinGecko rate).
6. **Send** → `@sounak` → amount → sign → receipt ("Delivered in Xs", **Verify** opens the explorer).
7. Bell → **Set alerts** → token, Above/Below, price → **Set alert** (allow notifications). The checker runs every 30 min.
8. **Explore**: Live allowance, Jars, Family pot, Gifts, Chores, Circles, Autopay, Red packets, Birthdays, Trips. Each write opens the wallet to sign.
9. Home → Practice (spot + perps) and Price alerts need no money. Swap uses **real mainnet funds**.
10. First backend call after idle can take ~50 s (Render free plan).

## Screenshots
| Home | Swap | Price alerts | Your money |
|---|---|---|---|
| <img src="docs/screenshots/home.png" width="200"> | <img src="docs/screenshots/swap.png" width="200"> | <img src="docs/screenshots/rates.png" width="200"> | <img src="docs/screenshots/tokens.png" width="200"> |

## Security and known gaps
- Program has **no admin**; checked math, `transfer_checked`, PDA-owned token vaults, an event per state change, LiteSVM tests for money-moving branches and failure cases.
- Upgrade authority is still held by the deploy key; it will be **burned after the final deploy**.
- A frozen USDC account can lock a circle or pot payout. Circle joining is open (anyone with the id can join).
- Practice perps ignore fees and funding payments. Trade/Spot (real-money GeckoTerminal screens) are still in the code but off the menu. Push alerts need an EAS build with push configured. Alerts fire on the next 30-min check, not instantly.
- Mainnet swaps are signed with the same MWA session as devnet; some wallets may ask to re-authorize for mainnet.
