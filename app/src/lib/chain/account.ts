"use client";
import { createClient, getBase58Decoder, getUtf8Encoder, type Address } from "@solana/kit";
import { solanaRpc } from "@solana/kit-plugin-rpc";
import { isWalletWarmingUp, walletSigner, type WalletState } from "@solana/kit-plugin-wallet";
import { useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { CLUSTER, RPC_URL } from "./chain";
import { nameOf } from "./names";

// The user's own Solana wallet (Phantom, Solflare… via Wallet Standard) is the whole account layer: it holds the
// keys, signs, and pays its own network fee. localStorage keeps only public info: {address, name}.

// ponytail: transaction v0 — every Kin transaction fits 1232 bytes and every wallet signs v0; move to v1 when wallets do.
export const client = createClient()
  .use(walletSigner({ chain: `solana:${CLUSTER}` }))
  .use(solanaRpc({ rpcUrl: RPC_URL, transactionConfig: { version: 0 } }));
export type AppClient = typeof client;
export type UiWallet = WalletState["wallets"][number];

const STORE = "kin.account";
const SESSION = "kin.session"; // read-only server session (see lib/server/session.ts) — not a key, can't move money

export type Profile = { address: Address; name?: string };
/** `ready` is false during SSR / wallet reconnect — never redirect before it is true. `canRead` = People/requests load without a wallet prompt. */
export type AccountState = { profile: Profile | null; unlocked: boolean; ready: boolean; canRead: boolean; accounts: DeviceAccount[] };
export type DeviceAccount = { address: Address; name?: string; kin?: boolean };

const saved = (): Profile | null => {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? "null");
  } catch {
    return null;
  }
};
const save = (p: Profile) => localStorage.setItem(STORE, JSON.stringify(p));

const connected = () => client.wallet.getState().connected;
const server: AccountState = { profile: null, unlocked: false, ready: false, canRead: false, accounts: [] };
let state = server;
const listeners = new Set<() => void>();

function compute(): AccountState {
  const { connected: c, status } = client.wallet.getState();
  const address = c?.account.address as Address | undefined;
  const s = saved();
  const profile = address ? { address, name: s?.address === address ? s.name : undefined } : null;
  return { profile, unlocked: !!c?.signer, ready: !isWalletWarmingUp(status), canRead: !!c || !!tokenFor(address), accounts: profile ? [{ ...profile, kin: true }] : [] };
}

function refresh() {
  state = compute();
  listeners.forEach((l) => l());
}

let wired = false;
let lastAddress: string | undefined;
function wire() {
  if (wired || typeof window === "undefined") return;
  wired = true;
  client.wallet.subscribe(() => {
    const a = connected()?.account.address as Address | undefined;
    if (a && a !== lastAddress) {
      // New wallet account: remember it and look up its @name onchain.
      if (saved()?.address !== a) save({ address: a });
      nameOf(a).then((name) => name && (save({ address: a, name }), refresh())).catch(() => {});
      void ensureReadSession();
    }
    lastAddress = a;
    refresh();
  });
  state = compute();
}

/** Wallets found on this device (Wallet Standard). */
const wallets = (): readonly UiWallet[] => client.wallet.getState().wallets;

/** Prefer Phantom: browsers ship their own wallet (e.g. Brave) that may not speak devnet. */
const preferred = (): UiWallet | undefined => wallets().find((w) => /phantom/i.test(w.name)) ?? wallets()[0];

/** Connect `wallet` (default: Phantom, else the first one found). Throws "no wallet" when none is installed. */
export async function connect(wallet: UiWallet | undefined = preferred()): Promise<Profile> {
  if (!wallet) throw new Error("no wallet");
  await client.wallet.connect(wallet);
  refresh();
  return state.profile!;
}

/** The connected account; connects the default wallet if needed. */
export const unlock = async (): Promise<Profile> => (connected() ? (state.profile ?? compute().profile!) : connect());

/** True when signing won't need a wallet connect first. */
export const isUnlocked = () => !!connected()?.signer;

/** Disconnect the wallet (it keeps the keys). */
export async function lock() {
  await client.wallet.disconnect().catch(() => {});
  refresh();
}

export function setName(name: string) {
  const p = state.profile;
  if (p) save({ ...p, name });
  refresh();
}

/** Forget this account on this device and disconnect the wallet (UI confirms first). */
export async function signOut() {
  const a = state.profile?.address;
  [STORE, a && sessionKey(a)].forEach((k) => k && localStorage.removeItem(k));
  await lock();
}

/** Signer for messages (server auth). Connects the wallet first if needed. Signature is base58. */
export async function getAccount(): Promise<{ address: Address; signMessage: (text: string) => Promise<string> }> {
  const { address } = await unlock();
  return {
    address,
    signMessage: async (text) => getBase58Decoder().decode(await client.wallet.signMessage(getUtf8Encoder().encode(text))),
  };
}

// --- Read session: one wallet signature buys 180 days of browsing People/requests without another prompt.

const sessionKey = (address: string) => `${SESSION}.${address}`;

/** Saved read token for `address` if unexpired (server re-checks the HMAC). */
function tokenFor(address: string | undefined): string | null {
  const t = typeof localStorage === "undefined" || !address ? null : localStorage.getItem(sessionKey(address));
  const [a, exp] = t?.split(".") ?? [];
  return t && address && a === address && Number(exp) > Date.now() / 1000 ? t : null;
}
export const readToken = () => tokenFor(state.profile?.address ?? saved()?.address);

/** Server rejected the token (expired/rotated secret): forget it; reads wait for the next signature. */
export function dropReadToken() {
  const a = state.profile?.address;
  if (a) localStorage.removeItem(sessionKey(a));
  refresh();
}

let sessionTry: Promise<void> | null = null;
/** Get a read token if a wallet is connected and we don't have a fresh one. */
export const ensureReadSession = () => (sessionTry ??= startReadSession().finally(() => (sessionTry = null)));

async function startReadSession() {
  const t = readToken();
  if (!connected()?.signer || (t && Number(t.split(".")[1]) - Date.now() / 1000 > 7 * 86400)) return; // fresh enough
  try {
    const a = await getAccount();
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = await a.signMessage(`Kin session ${a.address} ${ts}`);
    const res = await fetch("/api/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address: a.address, ts, sig }) });
    if (!res.ok) return; // ponytail: no token = reads fall back to per-request signatures
    localStorage.setItem(sessionKey(a.address), ((await res.json()) as { token: string }).token);
    refresh();
  } catch {}
}

const subscribe = (l: () => void) => (wire(), listeners.add(l), () => listeners.delete(l));
const snapshot = () => (wire(), state);

export function useAccount(): AccountState {
  return useSyncExternalStore(subscribe, snapshot, () => server);
}

/** For signed-in-only screens: redirects to "/?next=<here>" once ready if no wallet is connected. */
export function useRequireAccount(): AccountState {
  const s = useAccount();
  const router = useRouter();
  useEffect(() => {
    // Keep the deep link (pay link, QR, invoice…) so connecting returns here with everything pre-filled.
    if (s.ready && !s.profile) router.replace(`/?next=${encodeURIComponent(location.pathname + location.search)}`);
  }, [s.ready, s.profile, router]);
  return s;
}
