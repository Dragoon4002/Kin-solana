# Submission — Long Tail hackathon, Solana Mobile × CoinGecko track

## Track rules that decide scope
| Rule | What it means for Kin | Status |
|---|---|---|
| Native Android app (Expo / RN / Kotlin). PWAs, Bubblewrap, webshell **rejected** | `app/` (Next.js PWA) cannot be the entry. Expo app in `mobile/` is the entry (release APK builds) | ✅ |
| Start from official template (`npx solana-mobile@latest create`) | `mobile/` scaffolded from `expo-kit-anchor` template (Dec 11) | ✅ |
| Connect + sign through Mobile Wallet Adapter (or Seeker Connect) | `mobile/src/lib/chain/account.ts` = MWA bridge (@wallet-ui/react-native-kit): sign-in + every write signed in the wallet app | ✅ |
| CoinGecko data at the core, attributed wherever shown | Live FX for local-currency balances, token price alerts (push), Practice trading, Trade/Swap/Spot/Perps, token values on Your money. Credit on every screen showing it (Screen auto-credit when currency ≠ USD) | ✅ |
| No API key in APK, none in repo | Proxy `app/src/app/api/cg/*` on Render (kin-api) holds `COINGECKO_API_KEY`; APK only knows the backend URL | ✅ |
| Deployed: devnet or mainnet | Program live on devnet `8BS7…W4wY` (v3). Burn upgrade authority after final deploy | ✅ (authority todo) |
| Existing project → new, clearly separate feature built from 1 Dec, described in README | Solana program (Dec 10+) + native app + CoinGecko features. README section "Built from 1 Dec" (being refreshed Dec 14) | 🔄 |
| One project, one track | Enter **this** track only (not Consumer Apps) | decide |

## Deliverables (status Dec 14: all code pushed to `recovered-local-work`; repo still PRIVATE; no Release yet)
- [ ] Public GitHub repo (scan history for secrets, keep `references/`, `tasks/`, `.claude/` out)
- [ ] APK on a GitHub Release, linked from README (EAS links expire in 14 days)
- [ ] Demo video ≤3 min (YouTube/Loom/X, public link): MWA connect + sign on a phone or emulator with Fake Wallet
- [ ] README: setup steps, `.env.example` (no real keys), "How CoinGecko API is used", "How Solana Mobile is used", 2–4 screenshots/GIFs, "Built from 1 Dec"
- [ ] CoinGecko attribution on every screen showing its data
- [ ] Build-in-public posts on X tagging @solanamobile @coingecko_api @superteam

## Judge path (must work from a fresh APK install)
1. Install APK → **Connect** → MWA sheet (Fake Wallet or Seeker wallet) → sign-in message signed.
2. Needs devnet SOL (fee) + devnet USDC: in-app "Get test money" help (Solana faucet + Circle faucet links) — wallet pays its own fee (no relayer).
3. Pick `@handle` → see balance in local currency (live CoinGecko rate, attributed).
4. Send to `@sounak` → MWA sign → receipt.
5. Notifications → Set alerts → token price alert (above/below USD) → push when crossed (checker every 30 min) → tap opens Price alerts.
6. Scan/tap merchant code priced in local fiat → pay (with USDC, or any token if mainnet swap is in scope).

## Seeker bonus (optional)
- SKR / Seeker Genesis Token check → badge or perk on Me screen
- dApp Store readiness: publishing guide, icons, store listing, signed release APK
