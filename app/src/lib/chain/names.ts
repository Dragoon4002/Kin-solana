import type { Address } from "@solana/kit";
import { rpc } from "./chain";
import { fetchMaybeNameRecord, fetchMaybeOwnerRecord, findNamePda, findOwnerRecordPda } from "../solana/generated";

// @names live in the Kin program: PDA ["name", handle] → owner, PDA ["owner", owner] → handle. Isomorphic.

export const HANDLE_RE = /^[a-z0-9_]{3,20}$/;

/** "@Alice" → address, or null if unclaimed. */
export async function resolveName(handle: string): Promise<Address | null> {
  const h = handle.trim().replace(/^@/, "").toLowerCase();
  if (!HANDLE_RE.test(h)) return null;
  const rec = await fetchMaybeNameRecord(rpc, (await findNamePda({ handle: h }))[0]);
  return rec.exists ? rec.data.owner : null;
}

/** address → "alice" or "" if none. */
export async function nameOf(address: Address): Promise<string> {
  const rec = await fetchMaybeOwnerRecord(rpc, (await findOwnerRecordPda({ owner: address }))[0]);
  return rec.exists ? rec.data.handle : "";
}

/** "7xKX…9f0e" — shown only for accounts not on Kin (no @name). */
export const shortAddr = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
