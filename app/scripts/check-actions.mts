// Check (run by `pnpm check`): // Builds every pot / circle / mandate instruction (no chain, no send) and checks account wiring against the IDL:
// each named account sits at the IDL's index with the right address, PDAs match the program's seeds, remaining
// accounts are the right owners' dollar accounts in order, and the biggest transactions fit 1232 bytes.
// Run: node --experimental-transform-types --no-warnings --import ./scripts/ts-resolve.mjs scripts/check-actions.mts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  AccountRole, address, appendTransactionMessageInstructions, compileTransaction, createNoopSigner, createTransactionMessage,
  getAddressEncoder, getBase58Decoder, getProgramDerivedAddress, getTransactionEncoder, getU64Encoder, getUtf8Encoder, pipe,
  setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, type Address, type Blockhash, type Instruction,
} from "@solana/kit";
import { getCreateAssociatedTokenIdempotentInstructionAsync } from "@solana-program/token";
import { PROGRAM_ID, usdcAccount, USDC_MINT, ZERO } from "../src/lib/chain/chain.ts";
import * as ixs from "../src/lib/chain/ixs.ts";
import type { Circle, Mandate, Pot } from "../src/lib/solana/generated/index.ts";

const idl = JSON.parse(readFileSync(new URL("../../solana/target/idl/kin.json", import.meta.url), "utf8"));
const order = (name: string): string[] => idl.instructions.find((i: { name: string }) => i.name === name).accounts.map((a: { name: string }) => a.name);

const addr = (n: number) => address(getBase58Decoder().decode(new Uint8Array(32).fill(n)));
const pda = async (tag: string, who: Address, id: bigint) =>
  (await getProgramDerivedAddress({ programAddress: PROGRAM_ID, seeds: [getUtf8Encoder().encode(tag), getAddressEncoder().encode(who), getU64Encoder().encode(id)] }))[0];

/** Named accounts at IDL positions; then exactly `rem` writable remaining accounts. */
function check(name: string, ix: Instruction, want: Record<string, Address>, rem: Address[] = []) {
  const names = order(name);
  const accts = ix.accounts ?? [];
  assert.equal(accts.length, names.length + rem.length, `${name}: account count`);
  for (const [k, v] of Object.entries(want)) {
    const i = names.indexOf(k);
    assert.ok(i >= 0, `${name}: no account ${k}`);
    assert.equal(accts[i].address, v, `${name}: ${k}`);
  }
  rem.forEach((a, j) => {
    const m = accts[names.length + j];
    assert.equal(m.address, a, `${name}: remaining ${j}`);
    assert.equal(m.role, AccountRole.WRITABLE, `${name}: remaining ${j} writable`);
  });
}

async function txSize(payer: ReturnType<typeof createNoopSigner>, list: Instruction[]) {
  const msg = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(payer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash({ blockhash: ZERO as unknown as Blockhash, lastValidBlockHeight: 0n }, m),
    (m) => appendTransactionMessageInstructions(list, m),
  );
  return getTransactionEncoder().encode(compileTransaction(msg)).length;
}

const ata = usdcAccount;
const me = createNoopSigner(addr(1));
const id = 42n;

// ---------- pot ----------
const bens = [addr(2), addr(3), addr(4), addr(5), addr(6)];
const { pot, ix: potCreate } = await ixs.potCreateIx(me, id, 100n, bens, [2000, 2000, 2000, 2000, 2000]);
assert.equal(pot, await pda("pot", me.address, id));
check("pot_create", potCreate, { creator: me.address, mint: USDC_MINT, pot, vault: await ata(pot) });

const P: Pot = { discriminator: new Uint8Array(8), creator: me.address, mint: USDC_MINT, id, target: 100n, round: 0n, n: 2, bens: [...bens.slice(0, 2), ZERO, ZERO, ZERO], bps: [5000, 5000, 0, 0, 0], bump: 255 };
const benAtas = await Promise.all(bens.slice(0, 2).map(ata));
const c1 = createNoopSigner(addr(9));
check("pot_contribute", await ixs.potContributeIx(c1, pot, P, 5n), { contributor: c1.address, pot, vault: await ata(pot), contributor_ata: await ata(c1.address) }, benAtas);
check("pot_close", await ixs.potCloseIx(c1, pot, P), { closer: c1.address, creator: me.address, pot, vault: await ata(pot) }, benAtas);

// worst pot: 5 beneficiaries, all payout accounts created in the same payment
const P5 = { ...P, n: 5, bens, bps: [2000, 2000, 2000, 2000, 2000] };
const creates = await Promise.all(bens.map((owner) => getCreateAssociatedTokenIdempotentInstructionAsync({ payer: c1, owner, mint: USDC_MINT })));
const potSize = await txSize(c1, [...creates, await ixs.potContributeIx(c1, pot, P5, 100n)]);
console.log(`pot contribute (5 payouts + 5 new accounts): ${potSize} bytes`);
assert.ok(potSize <= 1232, "pot contribute too big");

// ---------- circle ----------
const { circle, ix: circleCreate } = await ixs.circleCreateIx(me, id, 10n, 12, 60n, 110n);
assert.equal(circle, await pda("circle", me.address, id));
check("circle_create", circleCreate, { creator: me.address, mint: USDC_MINT, circle, vault: await ata(circle), creator_ata: await ata(me.address) });

const members = Array.from({ length: 12 }, (_, i) => (i ? addr(20 + i) : me.address));
const C = (round: number): Circle => ({
  discriminator: new Uint8Array(8), creator: me.address, mint: USDC_MINT, id, contribution: 10n, deposit: 110n, period: 60n, roundStart: 1n,
  n: 12, joined: 12, round, paidCount: 0, started: true, bump: 255, members, paid: Array(12).fill(false), defaulted: Array(12).fill(false), dep: Array(12).fill(110n),
});
const m = createNoopSigner(members[3]);
check("circle_join", await ixs.circleJoinIx(m, circle, C(0)), { member: m.address, circle, vault: await ata(circle), member_ata: await ata(m.address) });
check("circle_leave", await ixs.circleLeaveIx(m, circle, C(0)), { member: m.address, creator: me.address, circle, vault: await ata(circle), member_ata: await ata(m.address) });
check("circle_pay", await ixs.circlePayIx(m, circle, C(0)), { member: m.address, circle, vault: await ata(circle), member_ata: await ata(m.address) });
check("circle_settle", await ixs.circleSettleIx(circle, C(4)), { creator: me.address, circle, vault: await ata(circle), payee_ata: await ata(members[4]) });
const last = await ixs.circleSettleIx(circle, C(11));
check("circle_settle", last, { creator: me.address, payee_ata: await ata(members[11]) }, await Promise.all(members.map(ata)));
const circleSize = await txSize(m, [last]);
console.log(`circle final settle (12 members): ${circleSize} bytes`);
assert.ok(circleSize <= 1232, "circle final settle too big");

// ---------- mandate ----------
const payee = addr(7);
const { mandate, ix: mCreate } = await ixs.mandateCreateIx(me, payee, id, 5n, 60n, 3, 1000n);
assert.equal(mandate, await pda("mandate", me.address, id));
check("mandate_create", mCreate, { payer: me.address, payee, mint: USDC_MINT, mandate, vault: await ata(mandate), payer_ata: await ata(me.address) });
const M: Mandate = { discriminator: new Uint8Array(8), payer: me.address, payee, mint: USDC_MINT, id, amount: 5n, period: 60n, start: 1000n, periods: 3, paid: 0, bump: 255 };
check("mandate_collect", await ixs.mandateCollectIx(mandate, M), { payer: me.address, mandate, vault: await ata(mandate), payee_ata: await ata(payee) });
check("mandate_cancel", await ixs.mandateCancelIx(me, mandate, M), { payer: me.address, mandate, vault: await ata(mandate), payee_ata: await ata(payee), payer_ata: await ata(me.address) });

console.log("check-actions: ok");
