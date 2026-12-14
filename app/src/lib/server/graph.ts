import "server-only";
import neo4j, { type Driver } from "neo4j-driver";
import { isAddress, type Address } from "@solana/kit";
import { toAddress } from "../chain/chain";
import { nameOf } from "../chain/names";
import { verifyToken, verifyWalletSig } from "./session";

// Phonebook graph (docs/ARCHITECTURE.md → Graph model). Optional: with no NEO4J_* env,
// every route answers empty/ok so the app still works.

const { NEO4J_URI, NEO4J_PASSWORD } = process.env;
const NEO4J_USER = process.env.NEO4J_USER ?? process.env.NEO4J_USERNAME; // Aura's credentials file uses NEO4J_USERNAME

export const graphEnabled = () => Boolean(NEO4J_URI && NEO4J_USER && NEO4J_PASSWORD);

let driver: Driver | null = null;
let ready: Promise<unknown> | null = null;

/**
 * Rate limit shared by every server instance (fixed window, one Rate node per key). The in-memory `allow`
 * only sees one instance, so anything abusable at scale also goes through this. Fails CLOSED in production
 * when the graph is missing or erroring (audit: an outage must not lift the limits); open in local dev.
 */
export async function allowShared(key: string, max: number, windowMs: number): Promise<boolean> {
  if (!graphEnabled()) return process.env.NODE_ENV !== "production";
  const bucket = Math.floor(Date.now() / windowMs);
  try {
    const [r] = await q<{ n: number }>(
      `MERGE (r:Rate {key: $key}) ON CREATE SET r.bucket = $bucket, r.n = 0
       SET r.n = CASE WHEN r.bucket = $bucket THEN r.n + 1 ELSE 1 END, r.bucket = $bucket, r.at = timestamp()
       RETURN r.n AS n`,
      { key, bucket },
    );
    return (r?.n ?? 0) <= max;
  } catch {
    return false;
  }
}

/** Run parameterised Cypher; rows as plain objects. */
export async function q<T = Record<string, unknown>>(cypher: string, params: Record<string, unknown> = {}): Promise<T[]> {
  if (!driver) {
    driver = neo4j.driver(NEO4J_URI!, neo4j.auth.basic(NEO4J_USER!, NEO4J_PASSWORD!), { disableLosslessIntegers: true });
    ready = Promise.all([
      driver.executeQuery("CREATE CONSTRAINT person_address IF NOT EXISTS FOR (p:Person) REQUIRE p.address IS UNIQUE"),
      driver.executeQuery("CREATE CONSTRAINT rate_key IF NOT EXISTS FOR (r:Rate) REQUIRE r.key IS UNIQUE"),
      driver.executeQuery("CREATE CONSTRAINT chore_id IF NOT EXISTS FOR (c:Chore) REQUIRE c.id IS UNIQUE"),
      driver.executeQuery("CREATE CONSTRAINT settlement_hash IF NOT EXISTS FOR (s:Settlement) REQUIRE s.hash IS UNIQUE"),
      driver.executeQuery("CREATE CONSTRAINT request_payment_hash IF NOT EXISTS FOR (u:RequestPayment) REQUIRE u.hash IS UNIQUE"),
    ]);
    const failed = driver;
    ready.catch(() => {
      if (driver !== failed) return;
      failed.close().catch(() => {});
      driver = null; // retry setup next call instead of caching the failure
    });
  }
  await ready;
  const { records } = await driver.executeQuery(cypher, params);
  return records.map((r) => r.toObject() as T);
}

/** Upsert the caller + optional other person with onchain-verified names. Prefix for write queries. */
export const UPSERT_ME = `
MERGE (me:Person {address: $me}) ON CREATE SET me.createdAt = timestamp()
SET me.name = coalesce($meName, me.name)`;
export const UPSERT_THEM = `
MERGE (p:Person {address: $them}) ON CREATE SET p.createdAt = timestamp()
SET p.name = coalesce($themName, p.name)`;

/** Onchain @name for an address (never trust client-supplied names), or null. */
export async function verifiedName(a: Address): Promise<string | null> {
  return (await nameOf(a).catch(() => "")) || null;
}

const MAX_SKEW_S = 300; // allowed clock skew for signed requests
const TOKEN_POSTS = new Set(["/api/pusher/auth", "/api/inbox", "/api/contacts/me", "/api/cg/alerts", "/api/messages/read", "/api/contacts/paid"]); // alerts: caller's own alerts only; paid: own recents + on-chain-verified card
/** Settling a request addressed to me (paid = verified on-chain, declined = mine to decline) — PATCH only, never creating requests. */
const TOKEN_PATCHES = new Set(["/api/requests"]);

/** Caller address from `x-kin-*` headers (wallet signature over `Kin contacts <address> <ts>`, ±300s), or null. */
async function authed(req: Request): Promise<Address | null> {
  const bearer = req.headers.get("authorization");
  // The read-session token is for READS only (browse without a wallet prompt). Writes need a fresh signature (audit),
  // except POSTs that only touch the caller's own view: realtime auth, mark-read, self-register.
  if (bearer) {
    const path = new URL(req.url).pathname;
    if (req.method !== "GET" && !TOKEN_POSTS.has(path) && !(req.method === "PATCH" && TOKEN_PATCHES.has(path))) return null;
    return bearer.startsWith("Bearer ") ? verifyToken(bearer.slice(7), process.env.SESSION_SECRET ?? "") : null;
  }
  const a = req.headers.get("x-kin-address") ?? "";
  const tsRaw = req.headers.get("x-kin-ts") ?? "";
  const sig = req.headers.get("x-kin-sig") ?? "";
  const ts = Number(tsRaw);
  if (!isAddress(a) || !/^\d{9,11}$/.test(tsRaw) || Math.abs(Date.now() / 1000 - ts) > MAX_SKEW_S) return null;
  return (await verifyWalletSig(a, `Kin contacts ${a} ${tsRaw}`, sig)) ? a : null;
}

/** Address from untrusted input, or null. */
export const addrOf = toAddress;

/** Positive integer amount in base units, as a string (≤ 1e9 dollars so Cypher toInteger is safe). */
export const validAmount = (v: unknown): v is string => typeof v === "string" && /^[1-9]\d{0,14}$/.test(v);

/** Shared route wrapper: auth → graph-off fallback → run → JSON. Never leaks internals. */
export async function route(req: Request, empty: unknown, fn: (me: Address, body: Record<string, unknown>) => Promise<Response | unknown>): Promise<Response> {
  const me = await authed(req);
  if (!me) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!graphEnabled()) return Response.json(empty);
  const body = req.method === "GET" ? {} : await req.json().catch(() => null);
  if (!body || typeof body !== "object") return Response.json({ error: "invalid" }, { status: 400 });
  try {
    const out = await fn(me, body);
    return out instanceof Response ? out : Response.json(out);
  } catch (e) {
    console.error("graph failed", (e as Error).message?.slice(0, 300));
    return Response.json({ error: "unavailable" }, { status: 503 });
  }
}

export const bad = (error = "invalid", status = 400) => Response.json({ error }, { status });
export const slowDown = () => bad("slow down", 429);
export const HOUR_MS = 3_600_000;

/** "a,b,c" → distinct addresses (escrow / record ids). Null when missing, malformed or more than 50. */
export function parseAddrs(s: string | null): Address[] | null {
  if (!s) return null;
  const ids = [...new Set(s.split(","))];
  return ids.length <= 50 && ids.every((i) => isAddress(i)) ? (ids as Address[]) : null;
}
