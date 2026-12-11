# Kin — Android app

Native Android app for Kin (Solana Mobile × CoinGecko track). Expo + React Native, scaffolded from the official
Solana Mobile template (`npx solana-mobile@latest create -t expo-kit-anchor`). Wallet: Mobile Wallet Adapter.
Network: Solana devnet, USDC.

## Run
```sh
pnpm install
cp .env.example .env.local        # public config only — no API keys in the app
ANDROID_HOME=~/Android/sdk pnpm android
```
Test the wallet flow with the Solana Mobile **Fake Wallet** on an emulator or device.

## Layout
- `src/app/` — screens (expo-router)
- `src/components/` — UI kit, icons, Kinko mascot, receipt
- `src/lib/chain/` — Solana: `account.ts` (Mobile Wallet Adapter bridge), `tx.ts` (every write: simulate → wallet signs → send → confirm)
- `src/lib/rates.ts` — live rates from CoinGecko via our backend proxy (the API key never ships in the app)
- `src/lib/solana/generated/` — generated program client (do not edit)
