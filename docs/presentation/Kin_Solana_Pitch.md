# Kin — narrative pitch (Solana Mobile × CoinGecko)

Spoken pitch, about 2:15 at a calm pace (~300 words of voice). Story arc: a family → the tension → the turn → the product → proof → why now → the ask.
Every number in here is either from our own build or a cited source. Lines marked **[verify]** must be re-checked before you say them.

---

## 1. The dinner (0:00–0:20)

> Say "crypto" at a family dinner and watch what happens.
> Someone puts their fork down and says one word: *scam*.
>
> And honestly? They're not wrong about what they've seen. Charts, hype, coins named after dogs.
> Nobody at that table has ever seen crypto do something *for a family*.

## 2. The family (0:20–0:45)

> Picture one. A student studying abroad. Mum, back home in India.
>
> Money between them moves in lumps. A big transfer at the start of term, then a worried phone call:
> *Did it arrive? Have you eaten? Don't spend it all at once.*
>
> Mum doesn't just want to *send* money. She wants it to behave. Pocket money that comes a little every day.
> A gift that opens on exam day. Chipping in with the cousins for a birthday dinner. Diwali money for everyone.
>
> Families already run money on rules. Banks can't hold those rules. A bank transfer forgets everything the moment you press send.

## 3. The turn (0:45–1:00)

> Crypto *can* hold rules — that's exactly what a program on Solana is.
> The problem was never the technology. It's that it was built to look like a casino.
>
> So we built **Kin: crypto that feels like family.**

## 4. What it does (1:00–1:40)

> Kin is a native Android app. You sign in with your own wallet through Mobile Wallet Adapter — Phantom approves,
> Kin never holds your keys.
>
> Your balance is dollars underneath, but you see *rupees* — at a live rate from CoinGecko.
>
> Then the family rules:
> Mum's allowance streams to you **every second**, and she can stop it any time.
> A gift from Mum opens on the day she picked — only you can claim it.
> A family pot pays out by itself when it's full, and you invite people with a Solana Blink they can chip into from any app.
> Savings circles, chores, autopay, red packets — the things families already do, enforced by our own program on Solana.
>
> And when Mum messages? You reply with money, like a text. One approval in Phantom — delivered in **16.6 seconds**, with a receipt anyone can check.

## 5. Safe by design (1:40–1:55)

> Curious about trading? Kin doesn't push you into it. You **practise** — spot and even leverage — with pretend money on live CoinGecko prices.
> Lose pretend money here, not real money out there.
>
> There's exactly one real-money screen, Swap, and Kin tells you so upfront.

## 6. Proof (1:55–2:05)

> This isn't a mock-up. The Kin program is live on Solana devnet, every money path is tested, and the APK is on GitHub — install it and try it today.

## 7. The ask (2:05–2:15)

> Next: mainnet, real families testing it with us, and a licensed partner so money can land in a rupee bank account.
>
> Kin. Crypto that feels like family — not a casino.

---

## Written version (form / README, ~120 words)

Say "crypto" at a family dinner and someone says "scam". Kin changes what crypto means to a family.
A student abroad and their mum at home don't just send money — they want it to behave: pocket money that arrives a little every day,
a gift that opens on exam day, cousins chipping in for a birthday, Diwali money for everyone. Kin is a native Android app
where those family rules run on our own Solana program: live allowances, dated gifts, family pots shared as Blinks,
savings circles, chores, autopay and red packets. You sign with your own wallet over Mobile Wallet Adapter, see every balance
in your own currency through CoinGecko, and learn trading only with pretend money. Crypto that feels like family, not a casino.

## One-liners
- **Tagline:** Crypto that feels like family, not a casino.
- **What it is:** Kin turns the money rules families already use — allowances, gifts, pots, circles — into programs on Solana, in a phone app your mum could use.
- **Why it wins this track:** native Android + MWA for every sign, CoinGecko at the core (local currency, practice trading, price alerts), deployed program on devnet.

---

## Claim hygiene (read before recording)
- **True from our build:** native Android (Expo, official Solana Mobile template), MWA sign-in and signing, no stored keys, program live on devnet (`8BS7…W4wY`), LiteSVM tests on money-moving paths, "Delivered in 16.6s" is the real recorded receipt, CoinGecko key server-only.
- **Say "devnet", never imply mainnet** for family features. Swap is the only mainnet screen.
- **Do not say** Kin is free, zero-fee, or pays out to Indian bank accounts — rupee payout needs a licensed partner (that's the ask).
- **"Install it today"** only holds once the repo is public and the APK release is rebuilt (current v1.0.0 APK predates the swap/one-trip fixes).
- **No invented quotes.** If you have a real line from a parent or student, put it in section 2 — it beats anything written here.
- **Optional stat for section 2 [verify]:** World Bank Remittance Prices Worldwide — global average cost of sending $200 (6.36% in Q3 2025; check the latest quarter): https://remittanceprices.worldbank.org/
