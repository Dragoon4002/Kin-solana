"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Address } from "@solana/kit";
import { DEFAULT_LOOK, type Look } from "@/components/kinko/Kinko";
import { isUnlocked as sessionOpen, useAccount } from "../chain/account";
import { listInvites, publishLook, publishedLook, subscribeDirectory } from "../social/contacts";
import { HANDLE_RE } from "../chain/names";
import { listCircles, listEscrows, listPots, listStreams, same } from "../chain/programs";

// Kinko closet + Kin Score. Unlocks come from real onchain history (lib/programs readers),
// plus invites (localStorage). Look is per-account in localStorage `kin.kinko.<address>`.

export type Ach = "joined" | "gave" | "allowance" | "jar" | "circle" | "chore" | "invite";
const POINTS: Record<Ach, number> = { joined: 10, gave: 15, allowance: 15, jar: 20, circle: 20, chore: 10, invite: 10 };

export const LEVELS = [[0, "Sprout"], [25, "Buddy"], [50, "Pal"], [75, "Champion"]] as const;
export type Level = (typeof LEVELS)[number][1];

export type ItemKind = "skin" | "expression" | "accessory";
/** `need`: an achievement, or a minimum Kin Score. `slot`: one accessory per slot. */
export type Item = { id: string; label: string; kind: ItemKind; need?: Ach | number; hint: string; slot?: "head" | "face" | "neck" | "side" };

export const ITEMS: Item[] = [
  { id: "classic", label: "Classic", kind: "skin", hint: "" },
  { id: "mint", label: "Pistachio", kind: "skin", need: 25, hint: "Reach Buddy level" },
  { id: "sunset", label: "Sunset", kind: "skin", need: 50, hint: "Reach Pal level" },
  { id: "night", label: "Night", kind: "skin", need: "circle", hint: "Join a circle and pay your turn" },
  { id: "gold", label: "Gold", kind: "skin", need: 75, hint: "Reach Champion level" },
  { id: "smile", label: "Smile", kind: "expression", hint: "" },
  { id: "grin", label: "Grin", kind: "expression", hint: "" },
  { id: "sleepy", label: "Sleepy", kind: "expression", hint: "" },
  { id: "wink", label: "Wink", kind: "expression", need: 25, hint: "Reach Buddy level" },
  { id: "cool", label: "Cool", kind: "expression", need: 50, hint: "Reach Pal level" },
  { id: "party", label: "Party hat", kind: "accessory", slot: "head", need: "invite", hint: "Invite a friend to Kin" },
  { id: "scarf", label: "Scarf", kind: "accessory", slot: "neck", need: "gave", hint: "Give an allowance or gift" },
  { id: "headphones", label: "Headphones", kind: "accessory", slot: "head", need: "allowance", hint: "Collect your allowance" },
  { id: "crown", label: "Crown", kind: "accessory", slot: "head", need: "jar", hint: "Fill a savings jar" },
  { id: "cap", label: "Cap", kind: "accessory", slot: "head", need: "circle", hint: "Pay your circle on time" },
  { id: "bow", label: "Bow", kind: "accessory", slot: "side", need: "chore", hint: "Get paid for a chore" },
  { id: "shades", label: "Shades", kind: "accessory", slot: "face", need: 50, hint: "Reach Pal level" },
  { id: "chain", label: "Necklace", kind: "accessory", slot: "neck", need: 75, hint: "Reach Champion level" },
];

// ---------- referrals ----------

/** Store `?ref=<handle>` (or `?u=`) from the URL (first one wins; not for people already on Kin). Call once on `/`. Sent to the server by registerMe. */
export function captureRef() {
  const sp = new URLSearchParams(location.search);
  const ref = (sp.get("ref") ?? sp.get("u"))?.toLowerCase();
  if (ref && HANDLE_RE.test(ref) && !localStorage.getItem("kin.ref") && !localStorage.getItem("kin.account")) localStorage.setItem("kin.ref", ref);
}

/** Count an invite the user sent (unlocks the party hat for them). */
export function noteInvite() {
  localStorage.setItem("kin.invited", String(Number(localStorage.getItem("kin.invited") ?? 0) + 1));
}

// ---------- achievements (onchain, cached) ----------
// Chore = OK-gated payment someone else made to me (KinEscrow approver=parent), released.

// ponytail: 60s in-memory cache per address; fine for a closet screen, add invalidation if it feels stale.
const cache = new Map<string, { at: number; p: Promise<Set<Ach>> }>();

async function load(me: Address): Promise<Set<Ach>> {
  const got = new Set<Ach>(["joined"]);
  if (localStorage.getItem("kin.ref") || Number(localStorage.getItem("kin.invited") ?? 0) > 0) got.add("invite");
  // Server knows invites made from other phones. Only ask when already unlocked — never prompt the wallet for this.
  const invites = !got.has("invite") && sessionOpen() ? listInvites().catch(() => null) : null;
  const [streams, pots, circles, escrows] = await Promise.allSettled([listStreams(me), listPots(me), listCircles(me), listEscrows(me)]);
  const inv = await invites;
  if (inv && (inv.invited.length > 0 || inv.invitedBy)) got.add("invite");
  if (streams.status === "fulfilled") {
    if (streams.value.some((s) => same(s.payee, me) && !same(s.payer, me) && s.withdrawn > 0n)) got.add("allowance");
    if (streams.value.some((s) => same(s.payer, me) && !same(s.payee, me))) got.add("gave");
  }
  if (pots.status === "fulfilled" && pots.value.some((p) => p.beneficiaries.some((b) => same(b, me)) && p.round > 0n)) got.add("jar");
  if (circles.status === "fulfilled" && circles.value.some((c) => c.round > 0 && c.members.some((m) => same(m.address, me) && !m.defaulted))) got.add("circle");
  if (escrows.status === "fulfilled") {
    const es = escrows.value.escrows;
    if (es.some((e) => e.kind === "chore" && e.settled && e.approved && same(e.to, me) && !same(e.from, me))) got.add("chore");
    if (es.some((e) => (e.kind === "gift" || e.kind === "link") && same(e.from, me) && !same(e.to, me))) got.add("gave");
  }
  return got;
}

function achievements(me: Address) {
  const key = me.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.p;
  const p = load(me);
  cache.set(key, { at: Date.now(), p });
  return p;
}

function scoreOf(got: Set<Ach>) {
  const score = [...got].reduce((s, a) => s + POINTS[a], 0);
  const i = LEVELS.findLastIndex(([min]) => score >= min);
  const next = LEVELS[i + 1]?.[0];
  const progress = next === undefined ? 1 : (score - LEVELS[i][0]) / (next - LEVELS[i][0]);
  return { score, level: LEVELS[i][1] as Level, progress };
}

export function isUnlocked(item: Item, got: Set<Ach>, score: number) {
  return item.need === undefined || (typeof item.need === "number" ? score >= item.need : got.has(item.need));
}

// ---------- look (localStorage) ----------

const listeners = new Set<() => void>();
const looks = new Map<string, { raw: string | null; look: Look }>();
const keyOf = (a: Address) => `kin.kinko.${a.toLowerCase()}`;

function readLook(a?: Address): Look {
  if (!a) return DEFAULT_LOOK;
  const key = keyOf(a);
  const raw = localStorage.getItem(key);
  const hit = looks.get(key);
  if (hit && hit.raw === raw) return hit.look;
  let look = DEFAULT_LOOK;
  try {
    if (raw) look = { ...DEFAULT_LOOK, ...(JSON.parse(raw) as Partial<Look>) };
  } catch {}
  looks.set(key, { raw, look });
  return look;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  window.addEventListener("storage", l);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", l);
  };
};

/** Kinko look, Kin Score/level and unlocked item ids for `address`. Never blocks render. */
export function useKinko(address?: Address) {
  const look = useSyncExternalStore(subscribe, () => readLook(address), () => DEFAULT_LOOK);
  const [got, setGot] = useState<{ for?: Address; set: Set<Ach> }>({ set: new Set(["joined"]) });

  useEffect(() => {
    if (!address) return;
    let live = true;
    achievements(address).then((set) => live && setGot({ for: address, set }));
    return () => {
      live = false;
    };
  }, [address]);

  const set = got.for === address ? got.set : new Set<Ach>(address ? ["joined"] : []);
  const { score, level, progress } = scoreOf(set);
  const unlocked = new Set(ITEMS.filter((i) => isUnlocked(i, set, score)).map((i) => i.id));
  const setLook = (next: Look) => {
    if (!address) return;
    localStorage.setItem(keyOf(address), JSON.stringify(next));
    listeners.forEach((l) => l());
    void publishLook(next); // others see my character
  };
  return { look, setLook, level, score, progress, unlocked, achievements: set, ready: got.for === address };
}

/** Look saved on this phone for `a`, or undefined if never customised. */
export const savedLook = (a: Address): Look | undefined => (localStorage.getItem(keyOf(a)) ? readLook(a) : undefined);

// ---------- avatars ----------

const AVATAR_SKINS = ["classic", "mint", "sunset", "night", "gold"];
const AVATAR_FACES = ["smile", "grin", "sleepy", "wink", "cool"];

/** Stable default character for someone who hasn't published a look: same name → same Kinko. */
function lookForName(name = ""): Look {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { skin: AVATAR_SKINS[h % AVATAR_SKINS.length], expression: AVATAR_FACES[(h >>> 3) % AVATAR_FACES.length], accessories: [] };
}

/** Look to show for @name: mine from this phone, others' published look, else the stable default. */
export function useAvatarLook(name?: string): Look {
  const { profile } = useAccount();
  const own = name !== undefined && name === profile?.name;
  const mine = useSyncExternalStore(subscribe, () => (own ? readLook(profile?.address) : undefined), () => undefined);
  const theirs = useSyncExternalStore(subscribeDirectory, () => publishedLook(name), () => undefined);
  return mine ?? theirs ?? lookForName(name);
}
