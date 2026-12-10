// Read-session token unit checks. Run: node --experimental-strip-types --no-warnings scripts/check-session.mts
import assert from "node:assert/strict";
import { createSignableMessage, generateKeyPairSigner, getBase58Decoder } from "@solana/kit";
import { signToken, verifyToken, verifyWalletSig } from "../src/lib/server/session.ts";

const S = "test-secret";
const A = "7EYnhQoR9YM3N7UoaKRoA44Uy8JeaZV3qyouov87awMs";
const now = 1_800_000_000;
const t = signToken(A, now + 60, S);

assert.equal(verifyToken(t, S, now), A, "valid token");
assert.equal(verifyToken(t, S, now + 61), null, "expired");
assert.equal(verifyToken(t, "other", now), null, "wrong secret");
assert.equal(verifyToken(t, "", now), null, "no secret");
const [a, exp, sig] = t.split(".");
assert.equal(verifyToken(`${"9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin"}.${exp}.${sig}`, S, now), null, "tampered address");
assert.equal(verifyToken(`${a}.${Number(exp) + 999}.${sig}`, S, now), null, "tampered expiry");
assert.equal(verifyToken(`${a}.${exp}.${sig.slice(0, -1)}${sig.at(-1) === "A" ? "B" : "A"}`, S, now), null, "tampered mac");
for (const bad of ["", "x", `${a}.${exp}`, `${t}.extra`, `nope.${exp}.${sig}`, `${a}.12.${sig}`, `${a}.${exp}.`])
  assert.equal(verifyToken(bad, S, now), null, `malformed: ${bad}`);

// Wallet signature (ed25519 over UTF-8 text, base58) — what lib/account getAccount().signMessage produces.
const kp = await generateKeyPairSigner();
const text = `Kin session ${kp.address} 1800000000`;
const [sigs] = await kp.signMessages([createSignableMessage(text)]);
const b58 = getBase58Decoder().decode(sigs[kp.address]);
assert.equal(await verifyWalletSig(kp.address, text, b58), true, "good wallet sig");
assert.equal(await verifyWalletSig(kp.address, text + "x", b58), false, "other text");
assert.equal(await verifyWalletSig(A, text, b58), false, "other address");
assert.equal(await verifyWalletSig(kp.address, text, "abc"), false, "malformed sig");
console.log("check-session: 18 ok");
