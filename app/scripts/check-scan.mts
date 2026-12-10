// Run: node --experimental-strip-types --no-warnings scripts/check-scan.mts
import assert from "node:assert/strict";
import { kinTarget } from "../src/lib/links/scan.ts";
import { USDC_MINT, walletTarget, walletUri } from "../src/lib/chain/walletUri.ts";

const O = "https://kin-money.vercel.app";
assert.equal(kinTarget(`${O}/send?to=sounak&amt=5000000&note=tea`, O), "/send?to=sounak&amt=5000000&note=tea");
assert.equal(kinTarget("http://localhost:3000/send?to=a_b", "http://localhost:3000"), "/send?to=a_b");
assert.equal(kinTarget(`${O}/claim#2.0xabc`, "http://localhost:3000"), "/claim#2.0xabc"); // prod links work from any origin
assert.equal(kinTarget("@Sounak", O), "/send?to=sounak");
assert.equal(kinTarget("https://evil.example/send?to=x", O), null);
assert.equal(kinTarget(`${O}/me`, O), null);
assert.equal(kinTarget("upi://pay?pa=x@y", O), null);
assert.equal(kinTarget("hello world", O), null);

// Solana Pay / other wallets
const ME = "7Z6e5zQZpWvoBXwGJw3xFeCXQjhMZp7WVwZ8DfJrJxqE";
assert.equal(walletUri(ME, 5_000_000n), `solana:${ME}?spl-token=${USDC_MINT}&amount=5`);
assert.equal(walletUri(ME, 2_500_000n), `solana:${ME}?spl-token=${USDC_MINT}&amount=2.5`);
assert.equal(walletUri(ME), `solana:${ME}?spl-token=${USDC_MINT}`);
assert.equal(walletTarget(walletUri(ME, 5_000_000n)), `/send?to=${ME}&amt=5000000`); // round-trip
assert.equal(walletTarget(walletUri(ME)), `/send?to=${ME}`);
assert.equal(walletTarget(`solana:${ME}?amount=0.000001`), `/send?to=${ME}&amt=1`); // no token = USDC
assert.equal(walletTarget(`solana:${ME}?amount=1.1234567`), null); // finer than 6 decimals
assert.equal(walletTarget(`solana:${ME}?amount=abc`), null);
assert.equal(walletTarget(`solana:${ME}?spl-token=So11111111111111111111111111111111111111112`), "other"); // other token
assert.equal(walletTarget(`  ${ME} `), `/send?to=${ME}`); // bare address, case kept
assert.equal(walletTarget("0x1234"), null);
assert.equal(walletTarget("@sounak"), null);
assert.equal(walletTarget(`${O}/send?to=sounak`), null);
assert.equal(kinTarget(walletUri(ME, 1n), O), null); // Kin parser leaves wallet codes alone
console.log("scan ok");
