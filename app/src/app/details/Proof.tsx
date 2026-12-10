"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { isSignature, type Signature } from "@solana/kit";
import { share } from "@/components/core/share";
import { ReceiptTicket, type Receipt } from "@/components/receipt/ReceiptTicket";
import { ReceiptTicketFailed, ReceiptTicketLoading, ReceiptTicketMissing } from "@/components/receipt/ReceiptStates";
import { useRequireAccount } from "@/lib/chain/account";
import { categoryOf, setCategory, setNote, noteOf } from "@/lib/ui/categories";
import { explorerTx, rpc, USDC_MINT, type Address } from "@/lib/chain/chain";
import { savedLook } from "@/lib/ui/kinko";
import { shareCard } from "@/lib/ui/shareCard";
import { describe } from "@/lib/chain/counterparty";
import { nameOf, shortAddr } from "@/lib/chain/names";
import { eventsFromLogs } from "@/lib/chain/programs";
import { play } from "@/lib/ui/sound";

// Not on Kin (no @name) → short address; the full one is copyable below.
const label = (n: string, a?: Address) => (n ? `@${n}` : a ? shortAddr(a) : "someone");

/** Who sent and who got dollars in payment `sig`: biggest loser → biggest gainer of dollar balance. */
async function load(sig: Signature, me?: Address): Promise<Receipt> {
  const tx = await rpc.getTransaction(sig, { maxSupportedTransactionVersion: 0, encoding: "json", commitment: "confirmed" }).send();
  if (!tx?.meta) throw new Error("receipt not found");
  const delta = new Map<Address, bigint>(); // owner → dollar change
  const add = (b: { owner?: Address; mint: Address; uiTokenAmount: { amount: string } }, sign: bigint) => {
    if (b.mint === USDC_MINT && b.owner) delta.set(b.owner, (delta.get(b.owner) ?? 0n) + sign * BigInt(b.uiTokenAmount.amount));
  };
  tx.meta.preTokenBalances?.forEach((b) => add(b, -1n));
  tx.meta.postTokenBalances?.forEach((b) => add(b, 1n));
  const rows = [...delta].sort((x, y) => (x[1] < y[1] ? -1 : 1));
  const [fromA, sent] = rows[0] ?? [];
  const [toA, got] = rows.at(-1) ?? [];
  const events = eventsFromLogs(tx.meta.logMessages ?? []);
  // A Kin record on one side (held money, allowance) has no @name: say what it was for ("Chore for @b").
  const side = async (a: Address | undefined, dir: "in" | "out") => {
    const n = a ? await nameOf(a).catch(() => "") : "";
    return n ? `@${n}` : (a && a !== me && (await describe(events, dir))) || label("", a);
  };
  const [from, to] = await Promise.all([side(fromA, "in"), side(toA, "out")]);
  return {
    explorer: explorerTx(sig),
    amount: got && got > 0n ? got : sent && sent < 0n ? -sent : 0n,
    from,
    to,
    fromA,
    toA,
    out: !!me && fromA === me,
    at: new Date(Number(tx.blockTime ?? 0) * 1000),
    block: tx.slot,
    ok: !tx.meta.err,
  };
}

// Receipt. Proof of payment (public-ledger record) lives ONLY here, for the curious and for judges.
export function Proof() {
  const { profile } = useRequireAccount();
  const router = useRouter();
  const params = useSearchParams();
  const tx = params.get("tx") ?? "";
  const hash = isSignature(tx) ? tx : null;
  const fresh = params.get("fresh") === "1";
  const ms = fresh ? Number(params.get("ms")) || 0 : 0; // speed only means something right after sending
  const me = profile?.address;
  const [r, setR] = useState<Receipt | null>(null);
  const [failed, setFailed] = useState(false);
  // Client-only under Suspense (useSearchParams), so localStorage reads are safe here.
  const [cat, setCat] = useState(() => (hash ? categoryOf(hash) : null));
  const back = fresh ? "/home" : "/activity";

  useEffect(() => {
    if (hash) load(hash, me).then(setR).catch(() => setFailed(true));
  }, [hash, me]);

  // Just sent and it went through: the "sent" sound (lib/sound.ts).
  useEffect(() => {
    if (fresh && r?.ok) play("sent");
  }, [fresh, r?.ok]);

  // Nudge the server so the other person's notification goes out now (fire-and-forget).
  useEffect(() => {
    if (fresh) fetch("/api/push/tick").catch(() => {});
  }, [fresh]);

  // The share picture is warmed by the ticket when the share sheet opens (receiptCard + look), no warm here.
  if (!hash || failed) return <ReceiptTicketMissing back={back} />;
  if (!r) return <ReceiptTicketLoading back={back} />;
  const look = me && savedLook(me);
  // Try again must never pay a Kin record directly: only a real person (named or a plain account) is kept.
  if (!r.ok) return <ReceiptTicketFailed r={r.to.startsWith("@") || (r.toA && r.to === shortAddr(r.toA)) ? r : { ...r, toA: undefined }} note={noteOf(hash)} back={back} />;
  return (
    <ReceiptTicket hash={hash} r={r} ms={ms} back={back} note={noteOf(hash)} onNote={(n) => setNote(hash, n)}
      cat={r.out ? cat : null} onCategory={(c) => (setCategory(hash, c.id), setCat(c))} look={look}
      onShare={(text, card) => (card ? shareCard(card, text) : share(text))} onTear={() => router.replace(back)} />
  );
}

