// Check: price-alert crossing logic, run by `pnpm check`.
import assert from "node:assert/strict";
import { COIN_ID, crossed } from "../src/lib/server/alerts.ts";

assert.equal(crossed({ above: 100, below: null }, 100), true, "above: equal fires");
assert.equal(crossed({ above: 100, below: null }, 99.99), false, "above: under waits");
assert.equal(crossed({ above: null, below: 0.5 }, 0.49), true, "below: under fires");
assert.equal(crossed({ above: null, below: 0.5 }, 0.51), false, "below: over waits");
assert.equal(crossed({ above: 100, below: null }, undefined), false, "no price (unknown coin) never fires");
assert.equal(crossed({ above: null, below: 5 }, 0), false, "zero price never fires");
assert.ok(COIN_ID.test("jupiter-exchange-solana") && !COIN_ID.test("bit,coin") && !COIN_ID.test("BTC"), "coin id shape");
console.log("check-alerts ok");
