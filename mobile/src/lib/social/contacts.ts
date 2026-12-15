import type { Address } from "@solana/kit";
import type { Person } from "./types";
import { DEFAULT_LOOK, type Look } from "./types";
import { Trie } from "./trie";
import { dropReadToken, getAccount, readToken, ensureReadSession } from "../chain/account";
import { HANDLE_RE } from "../chain/names";
import { API_URL } from "../chain/chain";
import { getCurrency } from "../chain/money";

// Client API for the phonebook graph (/api/contacts, /api/requests).
// Auth: read-session Bearer token when we have one (no wallet prompt); else a wallet signature (ed25519, base58)
// over `Kin contacts <address> <ts>`, cached 4 min (server accepts 5).

export type Contact = Person & { label: string };
export type Recent = Person & { count: number; total: string; last: number };
export type Suggestion = Person & { mutual: number };
export type Phonebook = { contacts: Contact[]; recents: Recent[]; suggested: Suggestion[] };
export type MoneyRequest = { id: string; from: Person; to: Person; amount: string; note: string; status: "open" | "paid" | "declined"; at: number; due: number | null; remindedAt: number | null };

let cached: { address: string; at: number; headers: Record<string, string> } | null = null;

/** Address from the saved profile (lib/account's public localStorage entry) — no wallet prompt needed. */
const savedAddress = () => {
  try {
    return (JSON.parse(localStorage.getItem("kin.account") ?? "null") as { address?: string } | null)?.address;
  } catch {
    return undefined;
  }
};

// Mirrors TOKEN_POSTS in app/src/lib/server/graph.ts: the only writes the read-session token may make.
const TOKEN_POSTS = ["/api/pusher/auth", "/api/inbox", "/api/contacts/me", "/api/cg/alerts", "/api/messages/read", "/api/contacts/paid"];
const TOKEN_PATCHES = ["/api/requests"]; // settle a request addressed to me (server: TOKEN_PATCHES)

let signing: Promise<Record<string, string>> | null = null; // one wallet prompt at a time, shared by concurrent requests

async function authHeaders(method = "GET", path = ""): Promise<Record<string, string>> {
  if (!readToken()) await ensureReadSession(); // one shared sign-in buys a token; later reads skip the wallet prompt
  const token = readToken();
  const bare = path.split("?")[0];
  const tokenOk = method === "GET" || TOKEN_POSTS.some((p) => bare.endsWith(p)) || (method === "PATCH" && TOKEN_PATCHES.some((p) => bare.endsWith(p)));
  if (token && tokenOk) return { authorization: `Bearer ${token}` }; // other writes: fresh signature (one wallet trip)
  if (cached && cached.address === savedAddress() && Date.now() - cached.at < 240_000) return cached.headers;
  return (signing ??= signFresh().finally(() => (signing = null)));
}

async function signFresh(): Promise<Record<string, string>> {
  const account = await getAccount();
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = await account.signMessage(`Kin contacts ${account.address} ${ts}`);
  const headers = { "x-kin-address": account.address, "x-kin-ts": ts, "x-kin-sig": sig };
  cached = { address: account.address, at: Date.now(), headers };
  return headers;
}

export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: { "content-type": "application/json", ...(await authHeaders(method, path)) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 401) {
    cached = null;
    if (readToken()) dropReadToken();
  }
  if (!res.ok) throw new Error(`network: contacts ${res.status}`);
  return res.json() as Promise<T>;
}

/** Upsert PAID edge after a confirmed payment. Fire-and-forget; never throws. */
export async function recordPayment(to: Address, amount: bigint, hash?: string): Promise<void> {
  await api("/api/contacts/paid", "POST", { to, amount: amount.toString(), hash }).catch(() => {});
}

// Public directory: every @name + its published Kinko look. Fetched once per session (no wallet prompt).
type Directory = { trie: Trie; looks: Map<string, Look> };
let directory: Promise<Directory> | null = null;
let dirLooks = new Map<string, Look>();
const dirListeners = new Set<() => void>();

function loadDirectory(): Promise<Directory> {
  directory ??= fetch(`${API_URL}/api/names`)
    .then((r) => r.json())
    .then((j: { names?: string[]; looks?: Record<string, string> }) => {
      const looks = new Map<string, Look>();
      for (const [n, raw] of Object.entries(j.looks ?? {})) {
        try { looks.set(n, { ...DEFAULT_LOOK, ...(JSON.parse(raw) as Partial<Look>) }); } catch {}
      }
      dirLooks = looks;
      dirListeners.forEach((l) => l());
      return { trie: new Trie(j.names ?? []), looks };
    })
    .catch(() => ((directory = null), { trie: new Trie(), looks: new Map<string, Look>() }));
  return directory;
}

/** All Kin @names as a prefix tree. */
export const loadNameTrie = () => loadDirectory().then((d) => d.trie);

/** Subscribe to a person's published look (undefined until the directory loads / if none). */
export const subscribeDirectory = (l: () => void) => {
  dirListeners.add(l);
  void loadDirectory();
  return () => dirListeners.delete(l);
};
export const publishedLook = (name?: string) => (name ? dirLooks.get(name) : undefined);

/** Publish my Kinko look so others see my character. Fire-and-forget. */
export async function publishLook(look: Look): Promise<void> {
  await api("/api/contacts/me", "POST", { look }).catch(() => {});
}

/**
 * Put me in the phonebook so people can find me. Fire-and-forget; never throws.
 * Also tells the server whose invite link I came from (`kin.ref`); server keeps only the first,
 * and my display currency (trip-mates see what I owe in it). Call again after changing currency.
 */
export async function registerMe(look?: Look): Promise<void> {
  const ref = localStorage.getItem("kin.ref") ?? "";
  await api("/api/contacts/me", "POST", { look, ref: HANDLE_RE.test(ref) ? ref : undefined, currency: getCurrency() }).catch(() => {});
}

export type Invites = { invited: { name: string; at: number; active: boolean }[]; invitedBy: string | null };
export const listInvites = () => api<Invites>("/api/invites");

// One phonebook fetch shared by Home, pickers and People (30 s TTL, per account). The last good one is also kept
// in localStorage per account (user decision, Oct 11) so People renders instantly and refreshes behind it.
let bookCache: { who?: string; at: number; p: Promise<Phonebook> } | null = null;
let lastBook: { who: string; book: Phonebook | null } | null = null;
const PEOPLE = (who: string) => `kin.people.${who}`;

export function listContacts(): Promise<Phonebook> {
  const who = savedAddress();
  if (bookCache && bookCache.who === who && Date.now() - bookCache.at < 30_000) return bookCache.p;
  // Never list me as one of "my people": no chatting with, requesting from or picking yourself.
  const notMe = <T extends { address: string }>(xs: T[] = []) => xs.filter((x) => x.address !== who);
  const p = api<Phonebook>("/api/contacts").then((b) => ({ ...b, contacts: notMe(b.contacts), recents: notMe(b.recents), suggested: notMe(b.suggested) }));
  bookCache = { who, at: Date.now(), p };
  p.then(
    (book) => {
      if (!who) return;
      lastBook = { who, book };
      try {
        localStorage.setItem(PEOPLE(who), JSON.stringify(book));
      } catch {}
    },
    () => bookCache?.p === p && (bookCache = null),
  );
  return p;
}

/** Last phonebook saved for this account, if any (no fetch). Same object until it changes (useSyncExternalStore-safe). */
export function cachedContacts(): Phonebook | null {
  const who = savedAddress();
  if (!who) return null;
  if (lastBook?.who !== who) {
    try {
      lastBook = { who, book: JSON.parse(localStorage.getItem(PEOPLE(who)) ?? "null") as Phonebook | null };
    } catch {
      lastBook = { who, book: null };
    }
  }
  return lastBook.book;
}

/** Recent + frequent people for pickers (recents first, then saved contacts). Never throws. */
export function recentPeople(): Promise<Person[]> {
  return listContacts()
    .then((book) => {
      const seen = new Set<string>();
      return [...book.recents, ...book.contacts]
        .filter((x) => x.name && !seen.has(x.address) && seen.add(x.address))
        .slice(0, 8)
        .map(({ address, name }) => ({ address, name }));
    })
    .catch(() => [] as Person[]);
}

/** Save someone with a nickname ("Mum"). */
export const addContact = (p: Person, label = "") =>
  api<{ ok: true }>("/api/contacts", "POST", { address: p.address, label }).finally(() => (bookCache = null));

/** Ask `to` for `amount` base units, optionally "pay by" `due` (unix ms). */
export const createRequest = (to: Address, amount: bigint, note: string, due: number | null = null) =>
  api<{ id: string }>("/api/requests", "POST", { to, amount: amount.toString(), note, due });

/** Nudge the payer of my open request (server allows once per 12h). */
export const remindRequest = (id: string) => api<{ ok: true }>("/api/requests", "POST", { action: "remind", id });

export const listRequests = () => api<{ incoming: MoneyRequest[]; outgoing: MoneyRequest[] }>("/api/requests");

/** Payer only. "paid" needs the delivered payment's hash (server checks it). */
export const settleRequest = (id: string, status: "paid" | "declined", hash?: string) =>
  api<{ ok: true }>("/api/requests", "PATCH", { id, status, hash });
