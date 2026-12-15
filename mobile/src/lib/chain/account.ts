import {
  appendTransactionMessageInstructions,
  compileTransaction,
  createTransactionMessage,
  getBase58Decoder,
  getBase64Encoder,
  getBase64EncodedWireTransaction,
  getSolanaErrorFromTransactionError,
  getUtf8Encoder,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  partiallySignTransactionMessageWithSigners,
  getSignatureFromTransaction,
  isWritableRole,
  type Address,
  type Instruction,
  type Transaction,
  type TransactionSendingSigner,
} from "@solana/kit";
import { transact, useMobileWallet, type AppIdentity, type WalletAuthorizationCache } from "@wallet-ui/react-native-kit";
import { useEffect, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { API_URL, rpc } from "./chain";
import { nameOf } from "./names";
import { previewOf, type ParsedAcc, type Preview } from "./preview";

// <PreviewHost/> registers this: shows what leaves the wallet and resolves true (continue) / false (cancel).
let confirmPreview: ((p: Preview) => Promise<boolean>) | null = null;
export const setPreviewHandler = (f: typeof confirmPreview) => void (confirmPreview = f);
/** What the wallet app shows when Kin asks to connect or approve. */
export const identity: AppIdentity = { name: "Kin", uri: "https://getkin.space", icon: "favicon.ico" };

// The user's own wallet app, reached through Mobile Wallet Adapter, is the whole account layer: it holds the
// keys, signs, and pays its own network fee. localStorage (SQLite-backed, see polyfill.js) keeps only public
// info: {address, name} and the read-session token.
//
// useMobileWallet() is a hook; lib code (tx.ts) is plain async functions. <WalletBridge/> (mounted once inside
// MobileWalletProvider) copies the hook's value into `w` so the same API as the web app works here.

type Wallet = ReturnType<typeof useMobileWallet>;
let w: Wallet | null = null;

const STORE = "kin.account";
const SESSION = "kin.session"; // read-only server session (app/src/lib/server/session.ts) — not a key, can't move money

export type Profile = { address: Address; name?: string };
/** `ready` is false until the wallet bridge mounted. */
export type AccountState = { profile: Profile | null; unlocked: boolean; ready: boolean; canRead: boolean };

const saved = (): Profile | null => {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? "null");
  } catch {
    return null;
  }
};
const save = (p: Profile) => localStorage.setItem(STORE, JSON.stringify(p));

// Wallet authorization (MWA auth token + accounts), kept on the device until the user removes Kin from this phone.
// Our own cache (instead of the provider's default) so we know when it has loaded: before that, "no account" only
// means "not read yet", and treating it as signed out made the app ask Phantom to connect again on every launch.
const AUTH = "kin.wallet-auth";
let hydrated = false;
let markHydrated: () => void;
const hydration = new Promise<void>((r) => (markHydrated = r));
export const walletCache: WalletAuthorizationCache = {
  async get() {
    try {
      return JSON.parse(localStorage.getItem(AUTH) ?? "null") ?? undefined;
    } catch {
      return undefined;
    } finally {
      // The provider sets the account right after this resolves; let that render land first.
      setTimeout(() => ((hydrated = true), markHydrated(), refresh()), 0);
    }
  },
  async set(v) {
    localStorage.setItem(AUTH, JSON.stringify(v));
  },
  async clear() {
    localStorage.removeItem(AUTH);
  },
};

let state: AccountState = { profile: null, unlocked: false, ready: false, canRead: false };
const listeners = new Set<() => void>();

function compute(): AccountState {
  const address = w?.account?.address;
  const s = saved();
  const profile = address ? { address, name: s?.address === address ? s.name : undefined } : null;
  return { profile, unlocked: !!address, ready: !!w && hydrated, canRead: !!address || !!tokenFor(address) };
}
function refresh() {
  state = compute();
  listeners.forEach((l) => l());
}

let lastAddress: string | undefined;
/** Mount once inside <MobileWalletProvider>. */
export function WalletBridge() {
  const wallet = useMobileWallet();
  const a = wallet.account?.address;
  useEffect(() => {
    bridge(wallet);
  });
  useEffect(() => {
    if (a && a !== lastAddress) {
      // New wallet account: remember it and look up its @name onchain.
      if (saved()?.address !== a) save({ address: a });
      nameOf(a).then((name) => name && (save({ address: a, name }), refresh())).catch(() => {});
    }
    if (a !== lastAddress) signer = null;
    lastAddress = a;
    refresh();
  }, [a]);
  return null;
}
function bridge(next: Wallet) {
  const first = !w;
  w = next;
  if (first) refresh();
}

const wallet = (): Wallet => {
  if (!w) throw new Error("no wallet");
  return w;
};

/** Open the wallet app and connect (MWA authorize). */
export async function connect(): Promise<Profile> {
  const acct = await wallet().connect();
  const address = acct.address as Address;
  // The hook re-renders (and WalletBridge refreshes) after authorize; answer from the result meanwhile.
  const s = saved();
  const profile = { address, name: s?.address === address ? s.name : undefined };
  if (s?.address !== address) save({ address });
  return profile;
}

/** The connected account; connects first if needed (only once the saved login has loaded). */
export async function unlock(): Promise<Profile> {
  await hydration;
  return w?.account ? compute().profile! : connect();
}
export const isUnlocked = () => !!w?.account;

export async function lock() {
  await w?.disconnect().catch(() => {});
  signer = null;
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

// ---------- Signing ----------

// One signer instance per account: kit rejects two different signer objects for the same address in one
// transaction, and tx.ts builds instructions (me()) before send() sets the fee payer.
// minContextSlot 0 = no constraint.
let signer: TransactionSendingSigner | null = null;
export async function me(): Promise<TransactionSendingSigner> {
  const { address } = await unlock();
  if (!signer || signer.address !== address) signer = wallet().getTransactionSigner(address, 0n);
  return signer;
}

/** Android pauses this app's network while the wallet is in front: wait until we're back. */
const backInFront = () =>
  AppState.currentState === "active"
    ? Promise.resolve()
    : new Promise<void>((resolve) => {
        const sub = AppState.addEventListener("change", (s) => s === "active" && (sub.remove(), resolve()));
      });

/**
 * Every write: build → simulate (a failing payment throws here, before the wallet opens) → wallet signs
 * (its account pays the fee) → Kin sends → confirmed. Returns the signature (receipt id). Extra signers in instructions (claim keys)
 * sign first; the wallet signs last.
 */
export async function sendIxs(ixs: Instruction[]): Promise<string> {
  const payer = await me();
  // Accounts this write can change: read before, and ask simulation for after → plain-words preview.
  const watch = [
    ...new Set([payer.address, ...ixs.flatMap((ix) => (ix.accounts ?? []).filter((a) => isWritableRole(a.role)).map((a) => a.address))]),
  ];
  const [{ value: blockhash }, { value: pre }] = await Promise.all([
    rpc.getLatestBlockhash().send(),
    rpc.getMultipleAccounts(watch, { encoding: "jsonParsed" }).send(),
  ]);
  const msg = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(payer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstructions(ixs, m),
  );
  const sim = await rpc
    .simulateTransaction(getBase64EncodedWireTransaction(compileTransaction(msg)), {
      encoding: "base64",
      sigVerify: false,
      replaceRecentBlockhash: true,
      accounts: { addresses: watch, encoding: "jsonParsed" },
    })
    .send();
  if (sim.value.err) throw getSolanaErrorFromTransactionError(sim.value.err);
  const preview = previewOf(payer.address, pre as ParsedAcc[], (sim.value.accounts ?? []) as ParsedAcc[]);
  if (preview.show && confirmPreview && !(await confirmPreview(preview))) throw new Error("rejected");

  // Wallet signs only; Kin submits. Some wallets (Fake Wallet, used by judges) never really submit on
  // sign-and-send, and this way the payment always goes to our devnet RPC. Claim keys sign first.
  const [signed] = await wallet().signTransactions([await partiallySignTransactionMessageWithSigners(msg)]);
  await backInFront();
  const sig = getSignatureFromTransaction(signed);
  await rpc.sendTransaction(getBase64EncodedWireTransaction(signed), { encoding: "base64", skipPreflight: true }).send();
  // ponytail: poll status (no websocket); 60s cap, then the receipt screen keeps checking.
  for (let i = 0; i < 60; i++) {
    const [st] = (await rpc.getSignatureStatuses([sig]).send()).value;
    if (st?.err) throw getSolanaErrorFromTransactionError(st.err);
    if (st?.confirmationStatus === "confirmed" || st?.confirmationStatus === "finalized") return sig;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("timeout");
}

/**
 * Mainnet signing (Swap). Kin's wallet session is devnet, so a ready-made mainnet transaction gets its own one-off MWA
 * session authorized for solana:mainnet. The wallet must sign with `owner` (the same key as the devnet session).
 * Errors: "mainnet-auth" (wallet refused mainnet, e.g. Phantom in Testnet Mode), "wrong-account", wallet rejection.
 */
export async function signOnMainnet(tx: Transaction, owner: string): Promise<Transaction> {
  const signed = await transact(async (w) => {
    const auth = await w.authorize({ chain: "solana:mainnet", identity }).catch((e: unknown) => {
      throw new Error(/reject|declin|cancel/i.test(String((e as Error)?.message)) ? "rejected" : "mainnet-auth");
    });
    const addr = getBase58Decoder().decode(getBase64Encoder().encode(auth.accounts[0].address)); // MWA gives base64
    if (addr !== owner) throw new Error("wrong-account");
    const [out] = await w.signTransactions({ transactions: [tx] });
    return out;
  });
  await backInFront();
  return signed;
}

/** Signer for messages (server auth). Signature is base58. */
export async function getAccount(): Promise<{ address: Address; signMessage: (text: string) => Promise<string> }> {
  const { address } = await unlock();
  return {
    address,
    signMessage: async (text) => {
      const [sig] = await wallet().signMessages([getUtf8Encoder().encode(text) as Uint8Array]);
      await backInFront();
      // MWA returns the message with the 64-byte ed25519 signature appended: keep the signature.
      return getBase58Decoder().decode(sig.slice(-64));
    },
  };
}

// ---------- Read session: one signature buys 180 days of People/requests reads without another prompt ----------

const sessionKey = (address: string) => `${SESSION}.${address}`;

function tokenFor(address: string | undefined): string | null {
  const t = !address ? null : localStorage.getItem(sessionKey(address));
  const [a, exp] = t?.split(".") ?? [];
  return t && address && a === address && Number(exp) > Date.now() / 1000 ? t : null;
}
export const readToken = () => tokenFor(state.profile?.address ?? saved()?.address);

export function dropReadToken() {
  const a = state.profile?.address;
  if (a) localStorage.removeItem(sessionKey(a));
  refresh();
}

let sessionTry: Promise<void> | null = null;
/** Get a read token if a wallet is connected and we don't have a fresh one (one wallet prompt). */
export const ensureReadSession = () => (sessionTry ??= startReadSession().finally(() => (sessionTry = null)));

let refusedAt = 0; // server refused: don't reopen the wallet in a loop
async function startReadSession() {
  if (Date.now() - refusedAt < 300_000) return;
  const t = readToken();
  if (!w?.account || (t && Number(t.split(".")[1]) - Date.now() / 1000 > 7 * 86400)) return; // fresh enough
  try {
    const a = await getAccount();
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = await a.signMessage(`Kin session ${a.address} ${ts}`);
    const res = await fetch(`${API_URL}/api/session`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address: a.address, ts, sig }) });
    if (!res.ok) return void (refusedAt = Date.now()); // ponytail: no token = reads fall back to per-request signatures
    localStorage.setItem(sessionKey(a.address), ((await res.json()) as { token: string }).token);
    refresh();
  } catch {
    refusedAt = Date.now(); // server unreachable or sign cancelled: don't reopen the wallet on every read
  }
}

const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));
const snapshot = () => state;
export function useAccount(): AccountState {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
