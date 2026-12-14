// Demo seed: @mum + @ravi (devnet keypairs outside the repo) fill @sounak's Kin with allowance, gift, pot, circle,
// chore, request, red packet, chats, trip and a payment. Idempotent: every step checks chain/backend first.
// Run:  cd app && node --experimental-transform-types --no-warnings --import ./scripts/ts-resolve.mjs scripts/seed-demo.mts [--dry-run]
// Env:  KIN_MUM_KEY, KIN_RAVI_KEY (Solana CLI keypair JSON; default ~/kin-release/demo-keys/{mum,ravi}.json),
//       KIN_SEED_STATE (packet link memory, default ~/kin-release/demo-keys/seed-state.json), KIN_API (backend URL).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import {
  appendTransactionMessageInstructions, createKeyPairSignerFromBytes, createKeyPairSignerFromPrivateKeyBytes, createTransactionMessage,
  getAddressEncoder, getBase58Decoder, getProgramDerivedAddress, getSignatureFromTransaction, getU64Encoder, getUtf8Encoder, pipe,
  sendTransactionWithoutConfirmingFactory, setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash,
  signBytes, signTransactionMessageWithSigners, type Address, type Instruction, type KeyPairSigner, type Signature,
} from "@solana/kit";
import { fetchMaybeToken, getCreateAssociatedTokenIdempotentInstructionAsync, getTransferCheckedInstruction } from "@solana-program/token";
import { PROGRAM_ID, rpc, usdcAccount, USDC_MINT, ZERO } from "../src/lib/chain/chain.ts";
import { nameOf, resolveName } from "../src/lib/chain/names.ts";
import { CHORE_MARK, expiryAfter, listCircles, listEscrows, listPots, listStreams, nowSec, potAdds, scanAny } from "../src/lib/chain/programs.ts";
import * as ixs from "../src/lib/chain/ixs.ts";
import {
  fetchCircle, fetchPot, findPacketPda, findStreamPda, getClaimNameInstructionAsync, getEscrowCreateInstructionAsync, getPacketCreateInstructionAsync,
  getPacketDecoder, getStreamCreateInstructionAsync, PACKET_DISCRIMINATOR, PacketMode,
} from "../src/lib/solana/generated/index.ts";

const DRY = process.argv.includes("--dry-run");
const API = process.env.KIN_API ?? "https://kin-api-vhn4.onrender.com";
const WEB = "https://getkin.space"; // mobile WEB_URL default (share links)
const KEYS = `${homedir()}/kin-release/demo-keys`;
const STATE = process.env.KIN_SEED_STATE ?? `${KEYS}/seed-state.json`;
const $ = (d: number) => BigInt(Math.round(d * 1e6)); // dollars → USDC base units
const DAY = 86_400;

// Amounts (USDC). ponytail: scaled so @mum's full run = $17 of her 20 (spec's $10 allowance + $2 circle = $24 wouldn't fit).
const ALLOWANCE = $(5), GIFT = $(2), POT_TARGET = $(10), POT_ADD = $(3), CIRCLE = $(1), CIRCLE_SEATS = 3, CHORE = $(1), PACKET = $(3), PAY = $(1);
const CIRCLE_DEPOSIT = CIRCLE * BigInt(CIRCLE_SEATS - 1); // program minimum
const MIN_SOL = 50_000_000n; // 0.05 SOL for fees + rent

const fmt = (u: bigint) => `$${(Number(u) / 1e6).toFixed(2)}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Retry devnet's public-RPC 429s (getProgramAccounts scans trip them). */
async function retry<T>(fn: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= 5 || !/429|Too Many/.test(String((e as Error).message))) throw e;
      await sleep(2000 * 2 ** i);
    }
  }
}
const die = (msg: string): never => (console.error(`\n✗ ${msg}`), process.exit(1));

async function loadKey(env: string, file: string): Promise<KeyPairSigner> {
  const path = process.env[env] ?? `${KEYS}/${file}`;
  if (!existsSync(path)) die(`missing keypair ${path} (set ${env})`);
  return createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(path, "utf8"))));
}

// ---------- chain ----------

const sendNoConfirm = sendTransactionWithoutConfirmingFactory({ rpc });

/** Simulate (preflight) → sign → send → wait FINALIZED (backend + later reads use finalized state). */
async function send(payer: KeyPairSigner, list: Instruction[]): Promise<string> {
  const { value: blockhash } = await rpc.getLatestBlockhash().send();
  const tx = await signTransactionMessageWithSigners(pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(payer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstructions(list, m),
  ));
  await sendNoConfirm(tx, { commitment: "confirmed" });
  const sig = getSignatureFromTransaction(tx);
  for (let i = 0; i < 60; i++) {
    await sleep(2000);
    const [s] = (await rpc.getSignatureStatuses([sig as Signature]).send()).value;
    if (s?.err) throw new Error(`tx ${sig} failed: ${JSON.stringify(s.err)}`);
    if (s?.confirmationStatus === "finalized") return (await sleep(1500), sig); // small gap for devnet rate limits
  }
  throw new Error(`tx ${sig} not finalized after 2 min`);
}

const randomId = () => crypto.getRandomValues(new BigUint64Array(1))[0];
const escrowPda = async (sender: Address, id: bigint) =>
  (await getProgramDerivedAddress({ programAddress: PROGRAM_ID, seeds: [getUtf8Encoder().encode("escrow"), getAddressEncoder().encode(sender), getU64Encoder().encode(id)] }))[0];

/** Same terms as app/src/lib/chain/tx.ts createEscrow (mode A, `to` set). */
async function createEscrow(sender: KeyPairSigner, to: Address, amount: bigint, t: { approver?: Address; unlockAt?: number; expiresAt?: number }) {
  const id = randomId();
  const escrow = await escrowPda(sender.address, id);
  const ix = await getEscrowCreateInstructionAsync({
    sender, mint: USDC_MINT, escrow, senderAta: await usdcAccount(sender.address), id, amount, to, claimKey: ZERO,
    approver: t.approver ?? ZERO, unlockAt: BigInt(t.unlockAt ?? 0), expiresAt: BigInt(t.expiresAt ?? 0), autoApproveAt: 0n,
  });
  return { sig: await send(sender, [ix]), id: escrow };
}

async function usdc(owner: Address): Promise<bigint | null> {
  const a = await fetchMaybeToken(rpc, await usdcAccount(owner));
  return a.exists ? a.data.amount : null;
}

// ---------- backend (x-kin-* wallet-signature auth, see app/src/lib/server/graph.ts) ----------

async function api<T = unknown>(who: KeyPairSigner, path: string, method = "GET", body?: unknown): Promise<T> {
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = await signBytes(who.keyPair.privateKey, getUtf8Encoder().encode(`Kin contacts ${who.address} ${ts}`));
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { "content-type": "application/json", "x-kin-address": who.address, "x-kin-ts": ts, "x-kin-sig": getBase58Decoder().decode(sig) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(90_000), // Render free plan: cold start ~50 s
  });
  const out = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(out)}`);
  return out as T;
}

// ---------- setup ----------

const mum = await loadKey("KIN_MUM_KEY", "mum.json");
const ravi = await loadKey("KIN_RAVI_KEY", "ravi.json");
const sounak = (await resolveName("sounak")) ?? die("@sounak not found in the on-chain name registry");
console.log(`${DRY ? "DRY RUN — " : ""}@mum ${mum.address} · @ravi ${ravi.address} · @sounak ${sounak}`);
console.log(`Backend ${API} (first call may take ~50 s to wake)…`);
await fetch(`${API}/api/names`, { signal: AbortSignal.timeout(90_000) }).catch(() => {});

const state: { packet?: { id: string; url: string; appUrl: string } } = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {};
type Contact = { address: string; label: string };
type Book = { contacts: Contact[]; recents: { address: string }[] };
const books = new Map<Address, Book>();
const book = async (who: KeyPairSigner) => books.get(who.address) ?? books.set(who.address, await api<Book>(who, "/api/contacts")).get(who.address)!;

/** Steps: `check` returns a detail if already there (skip), `run` does it and returns a detail. `skip` = can't do, why. */
type Step = { feature: string; payer?: KeyPairSigner; cost?: bigint; check?: () => Promise<string | null>; run?: () => Promise<string>; skip?: string };

const findPot = async () =>
  (await listPots(ravi.address)).find((p) => p.creator === ravi.address && p.round === 0n && p.target === POT_TARGET &&
    p.beneficiaries.length === 2 && p.beneficiaries.includes(sounak) && p.beneficiaries.includes(mum.address));
const findCircle = async () =>
  (await listCircles(mum.address)).find((c) => c.creator === mum.address && c.seats === CIRCLE_SEATS && c.contribution === CIRCLE);
const openPackets = async () =>
  (await scanAny(PACKET_DISCRIMINATOR, getPacketDecoder(), [8], mum.address)).filter(([, p]) => Number(p.expiresAt) > nowSec() + 3600);

function claimName(who: KeyPairSigner, handle: string): Step {
  return {
    feature: `name @${handle}`, payer: who,
    check: async () => {
      const mine = await nameOf(who.address);
      if (mine) return `@${mine}`;
      const owner = await resolveName(handle);
      if (owner) throw new Error(`@${handle} already owned by ${owner}`);
      return null;
    },
    run: async () => (await send(who, [await getClaimNameInstructionAsync({ owner: who, handle })]), `@${handle}`),
  };
}

function contacts(who: KeyPairSigner, list: [Address, string][]): Step {
  const missing = async () => {
    const have = new Set((await book(who).catch(() => ({ contacts: [] as Contact[] }))).contacts.map((c) => c.address));
    return list.filter(([a]) => !have.has(a));
  };
  return {
    feature: `contacts of ${who === mum ? "@mum" : "@ravi"}`,
    check: async () => ((await missing()).length ? null : list.map(([, l]) => l).join(", ")),
    run: async () => {
      for (const [address, label] of await missing()) await api(who, "/api/contacts", "POST", { address, label });
      return list.map(([, l]) => l).join(", ");
    },
  };
}

function chat(who: KeyPairSigner, lines: string[]): Step {
  const missing = async () => {
    const have = new Set((await api<{ body: string }[]>(who, `/api/messages?with=${sounak}`).catch(() => [])).map((m) => m.body));
    return lines.filter((l) => !have.has(l));
  };
  return {
    feature: `chat ${who === mum ? "@mum" : "@ravi"}→@sounak`,
    check: async () => ((await missing()).length ? null : `${lines.length} lines`),
    run: async () => {
      const todo = await missing();
      for (const body of todo) await api(who, "/api/messages", "POST", { to: sounak, body });
      return `${todo.length} lines sent`;
    },
  };
}

const steps: Step[] = [
  claimName(mum, "mum"),
  claimName(ravi, "ravi"),
  contacts(mum, [[ravi.address, "Ravi"], [sounak, "Sounak"]]),
  contacts(ravi, [[mum.address, "Mum"], [sounak, "Sounak"]]),
  {
    feature: "allowance @mum→@sounak", payer: mum, cost: ALLOWANCE,
    check: async () => {
      const s = (await listStreams(mum.address)).find((s) => s.payer === mum.address && s.payee === sounak && s.end > nowSec());
      return s ? `${s.id} (${fmt(s.amount)} until ${new Date(s.end * 1000).toISOString().slice(0, 10)})` : null;
    },
    run: async () => {
      const id = randomId(), start = nowSec();
      const [stream] = await findStreamPda({ payer: mum.address, id });
      await send(mum, [await getStreamCreateInstructionAsync({
        payer: mum, payee: sounak, mint: USDC_MINT, stream, payerAta: await usdcAccount(mum.address),
        id, total: ALLOWANCE, start: BigInt(start), end: BigInt(start + 30 * DAY),
      })]);
      return `${stream} (${fmt(ALLOWANCE)} over 30 days)`;
    },
  },
  {
    feature: "gift @mum→@sounak", payer: mum, cost: GIFT,
    check: async () => (await listEscrows(mum.address, "gift")).escrows.find((e) => e.from === mum.address && e.to === sounak)?.id ?? null,
    run: async () => {
      const { id } = await createEscrow(mum, sounak, GIFT, { unlockAt: nowSec() }); // gift = unlockAt set; already open
      await api(mum, "/api/gift-notes", "POST", { id, body: "Happy exams! 📚" });
      return id;
    },
  },
  {
    feature: "pot (by @ravi, for @sounak+@mum)", payer: ravi,
    check: async () => (await findPot())?.id ?? null,
    run: async () => {
      const { pot, ix } = await ixs.potCreateIx(ravi, randomId(), POT_TARGET, [sounak, mum.address], [5000, 5000]);
      await send(ravi, [ix]);
      return `${pot} (goal ${fmt(POT_TARGET)}; no title onchain)`;
    },
  },
  ...[ravi, mum].map((who): Step => ({
    feature: `pot chip-in ${who === mum ? "@mum" : "@ravi"}`, payer: who, cost: POT_ADD,
    check: async () => {
      const p = await findPot();
      return p && (await potAdds(p.id)).some((a) => a.from === who.address) ? fmt(POT_ADD) : null;
    },
    run: async () => {
      const p = (await findPot()) ?? die("pot missing");
      await send(who, [await ixs.potContributeIx(who, p.id, (await fetchPot(rpc, p.id)).data, POT_ADD)]);
      return fmt(POT_ADD);
    },
  })),
  {
    feature: "circle (by @mum, 3 seats)", payer: mum, cost: CIRCLE_DEPOSIT,
    check: async () => {
      const c = await findCircle();
      return c ? `${WEB}/circle/join#${c.id}` : null;
    },
    run: async () => {
      const { circle, ix } = await ixs.circleCreateIx(mum, randomId(), CIRCLE, CIRCLE_SEATS, BigInt(7 * DAY), CIRCLE_DEPOSIT);
      await send(mum, [ix]);
      return `${WEB}/circle/join#${circle}`;
    },
  },
  {
    feature: "circle join @ravi", payer: ravi, cost: CIRCLE_DEPOSIT,
    check: async () => ((await findCircle())?.members.some((m) => m.address === ravi.address) ? "seat 2 (seat 3 left for @sounak)" : null),
    run: async () => {
      const c = (await findCircle()) ?? die("circle missing");
      await send(ravi, [await ixs.circleJoinIx(ravi, c.id, (await fetchCircle(rpc, c.id)).data)]);
      return "seat 2 (seat 3 left for @sounak)";
    },
  },
  {
    feature: "chore @mum→@sounak", payer: mum, cost: CHORE,
    check: async () => (await listEscrows(mum.address, "chore")).escrows.find((e) => e.from === mum.address && e.to === sounak)?.id ?? null,
    run: async () => {
      const { id } = await createEscrow(mum, sounak, CHORE, { approver: mum.address, unlockAt: CHORE_MARK, expiresAt: expiryAfter(nowSec()) });
      await api(mum, "/api/chores", "POST", { id, title: "Clean your room 🧹", due: nowSec() + 3 * DAY });
      return id;
    },
  },
  {
    feature: "request @ravi→@sounak", payer: ravi,
    check: async () => {
      const { outgoing } = await api<{ outgoing: { id: string; to: { address: string }; note: string; status: string }[] }>(ravi, "/api/requests");
      return outgoing.find((r) => r.to.address === sounak && r.note === "Pizza 🍕" && r.status === "open")?.id ?? null;
    },
    run: async () => (await api<{ id: string }>(ravi, "/api/requests", "POST", { to: sounak, amount: $(4).toString(), note: "Pizza 🍕" })).id,
  },
  {
    feature: "red packet @mum (Diwali, 3 shares)", payer: mum, cost: PACKET,
    check: async () => {
      const open = await openPackets();
      if (!open.length) return null;
      const known = open.find(([id]) => id === state.packet?.id);
      return known ? state.packet!.url : `${open[0][0]} (link not in ${STATE}; reclaim after expiry or delete it to re-create)`;
    },
    run: async () => {
      // packetLinks.ts createPacket: throwaway claim key in the link fragment; open for 24 h.
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      const key = await createKeyPairSignerFromPrivateKeyBytes(bytes);
      const id = randomId();
      const [packet] = await findPacketPda({ creator: mum.address, id });
      await send(mum, [await getPacketCreateInstructionAsync({
        creator: mum, mint: USDC_MINT, packet, creatorAta: await usdcAccount(mum.address), id, total: PACKET, shares: 3,
        mode: PacketMode.Equal, amounts: [], claimKey: key.address, expiresAt: BigInt(nowSec() + DAY),
      })]);
      const frag = `${packet}.${getBase58Decoder().decode(bytes)}&t=diwali`;
      state.packet = { id: packet, url: `${WEB}/packet/open#${frag}`, appUrl: `kin://packet/open#${frag}` };
      writeFileSync(STATE, JSON.stringify(state, null, 2), { mode: 0o600 });
      return `${state.packet.url}  (app: ${state.packet.appUrl})`;
    },
  },
  chat(mum, ["Sent your allowance, eat well!", "Call me after your exam ❤️"]),
  chat(ravi, ["Bro, pizza money 🍕 when you can", "Goa trip costs are in Kin, settle up whenever"]),
  {
    feature: "trip 'Goa trip' (by @ravi)", payer: ravi,
    check: async () => (await api<{ trips: { id: string; name: string }[] }>(ravi, "/api/trips")).trips.find((t) => t.name === "Goa trip")?.id ?? null,
    run: async () => {
      const { id } = await api<{ id: string }>(ravi, "/api/trips", "POST", { name: "Goa trip", members: [mum.address, sounak] });
      const all = [ravi.address, mum.address, sounak];
      const exp = (payer: Address, amount: number, note: string, category: string, participants = all) =>
        ({ action: "expense", payer, amount: $(amount).toString(), note, category, participants });
      await api(ravi, `/api/trips/${id}`, "POST", exp(ravi.address, 12, "Beach hotel", "travel"));
      await api(mum, `/api/trips/${id}`, "POST", exp(mum.address, 6, "Seafood dinner", "food"));
      await api(ravi, `/api/trips/${id}`, "POST", exp(ravi.address, 4.5, "Scooter rental", "travel", [ravi.address, sounak]));
      return `${id} (3 expenses)`;
    },
  },
  { feature: "birthday reminder", skip: "birthdays are private to whoever adds them (GET returns only mine): needs @sounak's signature" },
  {
    feature: "payment @mum→@sounak", payer: mum, cost: PAY,
    check: async () => ((await book(mum)).recents.some((r) => r.address === sounak) ? "already in @mum's recents" : null),
    run: async () => {
      const ata = await usdcAccount(sounak);
      const sig = await send(mum, [
        await getCreateAssociatedTokenIdempotentInstructionAsync({ payer: mum, owner: sounak, mint: USDC_MINT }),
        getTransferCheckedInstruction({ source: await usdcAccount(mum.address), mint: USDC_MINT, destination: ata, authority: mum, amount: PAY, decimals: 6 }),
      ]);
      await api(mum, "/api/contacts/paid", "POST", { to: sounak, amount: PAY.toString(), hash: sig });
      await api(mum, "/api/messages", "POST", { to: sounak, body: "For your metro card 🚇" }); // the note (transfers carry none)
      return sig;
    },
  },
];

// ---------- plan ----------

type Row = { feature: string; status: string; detail: string };
const rows: Row[] = [];
const todo: Step[] = [];
const need = new Map<Address, bigint>([[mum.address, 0n], [ravi.address, 0n]]);
for (const s of steps) {
  if (s.skip) { rows.push({ feature: s.feature, status: "skipped", detail: s.skip }); continue; }
  try {
    const have = await retry(s.check!);
    await sleep(500);
    if (have) { rows.push({ feature: s.feature, status: "exists", detail: have }); continue; }
    todo.push(s);
    if (s.payer && s.cost) need.set(s.payer.address, need.get(s.payer.address)! + s.cost);
    rows.push({ feature: s.feature, status: DRY ? "planned" : "todo", detail: s.cost ? fmt(s.cost) : "" });
  } catch (e) {
    rows.push({ feature: s.feature, status: "blocked", detail: (e as Error).message.slice(0, 160) });
  }
}

console.log("\nBalances:");
const short: string[] = [];
for (const [who, name] of [[mum, "@mum"], [ravi, "@ravi"]] as const) {
  const [have, sol] = await Promise.all([usdc(who.address), rpc.getBalance(who.address).send()]);
  const want = need.get(who.address)!;
  console.log(`  ${name}: ${fmt(have ?? 0n)} USDC${have === null ? " (no USDC account yet)" : ""}, ${(Number(sol.value) / 1e9).toFixed(3)} SOL · this run needs ${fmt(want)} USDC`);
  if ((have ?? 0n) < want) short.push(`${name} has ${fmt(have ?? 0n)} USDC, needs ${fmt(want)} — top up ${who.address} (Circle devnet faucet)`);
  if (sol.value < MIN_SOL && todo.some((s) => s.payer === who)) short.push(`${name} has under 0.05 SOL for fees`);
}

const table = () => {
  const w = Math.max(...rows.map((r) => r.feature.length));
  console.log(`\n${"feature".padEnd(w)}  status    detail\n${"-".repeat(w + 60)}`);
  for (const r of rows) console.log(`${r.feature.padEnd(w)}  ${r.status.padEnd(8)}  ${r.detail}`);
};

if (DRY || short.length || !todo.length) {
  table();
  if (short.length) console.log(`\n✗ Not enough to seed:\n  ${short.join("\n  ")}`);
  console.log(DRY ? "\nDry run: nothing sent." : todo.length ? "" : "\nAll seeded already.");
  process.exit(short.length && !DRY ? 1 : 0);
}

// ---------- run ----------

for (const s of todo) {
  const row = rows.find((r) => r.feature === s.feature)!;
  process.stdout.write(`→ ${s.feature}… `);
  try {
    row.detail = await s.run!(); // no retry: a half-done step (tx sent, note failed) must not pay twice; re-run the script instead
    row.status = "done";
    console.log("done");
  } catch (e) {
    row.status = "failed";
    row.detail = (e as Error).message.slice(0, 200);
    console.log(`failed: ${row.detail}`);
  }
}
table();
