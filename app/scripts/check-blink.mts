// Check (run by `pnpm check`): Blink amounts + transactions build offline and decode to the right instructions.
import assert from "node:assert/strict";
import { address, getBase64Encoder, getCompiledTransactionMessageDecoder, getTransactionDecoder, type Blockhash } from "@solana/kit";
import { payTx, potTx, usdUnits } from "../src/lib/server/blink.ts";
import { parseCard, words } from "../src/app/api/card/params.ts";
import { KIN_PROGRAM_ADDRESS, type Pot } from "../src/lib/solana/generated/index.ts";

assert.equal(usdUnits("5"), 5_000_000n);
assert.equal(usdUnits("0.01"), 10_000n);
assert.equal(usdUnits("12.5"), 12_500_000n);
for (const bad of [null, "", "0", "0.00", "-1", "1e3", "1.234", "1000000", " 5"]) assert.equal(usdUnits(bad), null, String(bad));

assert.equal(words(parseCard(new URLSearchParams("kind=win&title=Saved%20%2450&sub=Bike%20fund"))!).head, "Saved $50");
assert.equal(words(parseCard(new URLSearchParams("kind=win&sub=x&pay=bob"))!).sub, "x");
assert.equal(words(parseCard(new URLSearchParams("kind=alert&title=Bitcoin%20is%20above%20%24100k"))!).sub, "Data by CoinGecko");

const hash = { blockhash: "11111111111111111111111111111111" as Blockhash, lastValidBlockHeight: 0n };
const me = address("9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin");
const bob = address("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU");
const msg = (b64: string) => {
  const tx = getTransactionDecoder().decode(getBase64Encoder().encode(b64));
  return getCompiledTransactionMessageDecoder().decode(tx.messageBytes);
};

// pay: create-ATA (idempotent) + transferChecked, fee payer = the person
const pay = msg(await payTx(me, bob, 5_000_000n, hash));
assert.equal(pay.staticAccounts[0], me);
assert.equal(pay.instructions.length, 2);

// pot: contribute only; + one create-ATA per distinct beneficiary when it fills
const pot = address("So11111111111111111111111111111111111111112");
const p = { target: 10_000_000n, n: 2, bens: [bob, me, ...Array(8).fill(bob)], mint: bob } as unknown as Pot;
const prog = (m: ReturnType<typeof msg>) => m.instructions.filter((i) => m.staticAccounts[i.programAddressIndex] === KIN_PROGRAM_ADDRESS).length;
const half = msg(await potTx(me, pot, p, 0n, 1_000_000n, hash));
assert.equal(half.instructions.length, 1);
assert.equal(prog(half), 1);
const fill = msg(await potTx(me, pot, p, 9_000_000n, 1_000_000n, hash));
assert.equal(fill.instructions.length, 3);

console.log("blink ok");
