"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { share } from "@/components/core/share";
import { PersonPicker, type Person } from "@/components/social/PersonPicker";
import { AmountInput } from "@/components/social/bits";
import { Avatar, Button, Delivered, ErrorText, Ico, inputClass, Screen, Tabs } from "@/components/ui";
import { getAccount, isUnlocked, useRequireAccount } from "@/lib/chain/account";
import { getBalance } from "@/lib/chain/activity";
import { toAddress } from "@/lib/chain/chain";
import { CATEGORIES, setCategory, setNote, type CategoryId } from "@/lib/ui/categories";
import { parseAmt, unitsToLocal } from "@/lib/links/payLink";
import { createLink } from "@/lib/links/claimLink";
import { recordPayment } from "@/lib/social/contacts";
import { humanError } from "@/lib/chain/errors";
import { formatMoney, fromLocal, getCurrency } from "@/lib/chain/money";
import { nameOf, resolveName, shortAddr } from "@/lib/chain/names";
import { sendDollars } from "@/lib/chain/tx";

type Mode = "person" | "link";
const MODES = [["person", "To a person"], ["link", "As a link"]] as const;
const AMOUNT_RE = /^\d{0,9}(\.\d{0,2})?$/;

/** Settle time for the "Delivered in 0.8s" tick (already signed, so this is network time). */
async function timed<T>(run: () => Promise<T>): Promise<[T, number]> {
  const t0 = performance.now();
  const v = await run();
  return [v, performance.now() - t0];
}

// Rendered client-only (useSearchParams under Suspense), so reading localStorage in initial state is safe.
export function SendForm() {
  useRequireAccount();
  const router = useRouter();
  const params = useSearchParams();
  const rawTo = params.get("to")?.trim() ?? "";
  const toAddr = toAddress(rawTo); // scanned from another app's code: raw account (case-sensitive), shown by its Kin name if any
  const to = toAddr ?? rawTo.replace(/^@/, "").toLowerCase();
  const [currency] = useState(getCurrency);
  const [mode, setMode] = useState<Mode>("person");
  const [person, setPerson] = useState<Person | null>(null);
  const [picking, setPicking] = useState(!to);
  // From a pay link / QR: exact dollar units (`amt`) win over a typed local `amount`.
  const [linkUnits] = useState(() => parseAmt(params.get("amt")));
  const [amount, setAmount] = useState(() => {
    if (linkUnits) return unitsToLocal(linkUnits, currency);
    const a = params.get("amount") ?? "";
    return AMOUNT_RE.test(a) ? a : "";
  });
  const [note, setNoteText] = useState(() => (params.get("note") ?? "").slice(0, 80));
  const [cat, setCat] = useState<CategoryId | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [link, setLink] = useState<{ url: string; units: bigint } | null>(null);
  const [copied, setCopied] = useState(false);
  const [addrCopied, setAddrCopied] = useState(false);

  useEffect(() => {
    if (!to) return;
    if (toAddr) {
      nameOf(toAddr).catch(() => "").then((name) => setPerson({ address: toAddr, name }));
      return;
    }
    resolveName(to)
      .then((a) => (a ? setPerson({ address: a, name: to }) : setPicking(true)))
      .catch(() => setPicking(true));
  }, [to, toAddr]);

  const units = linkUnits && amount === unitsToLocal(linkUnits, currency) ? linkUnits : Number(amount) > 0 ? fromLocal(amount, currency) : 0n;
  const ready = units > 0n && (mode === "link" || person);
  const who = person?.name ? `@${person.name}` : person ? shortAddr(person.address) : "";

  function label(hash: string) {
    if (cat) setCategory(hash, cat);
    setNote(hash, note);
  }

  async function send() {
    if (!ready) return;
    setErr("");
    setStatus(isUnlocked() ? "Sending…" : "Confirm in the pop-up");
    const slow = setTimeout(() => setStatus("Almost there…"), 2500);
    try {
      const account = await getAccount();
      if ((await getBalance(account.address)) < units) throw new Error("insufficient balance");
      setStatus(mode === "link" ? "Holding it safely…" : `Sending to ${who}…`);
      if (mode === "link") {
        const { url, sig } = await createLink(account.address, units);
        label(sig);
        setLink({ url, units });
      } else {
        const [hash, ms] = await timed(() => sendDollars(person!.address, units));
        label(hash);
        if (person!.name) recordPayment(person!.address, units, hash).catch(() => {}); // not on Kin: keep them out of the phonebook
        router.replace(`/details?tx=${hash}&fresh=1&ms=${Math.round(ms)}`);
        return; // keep the progress screen up while the receipt loads
      }
    } catch (e) {
      setErr(humanError(e));
    } finally {
      clearTimeout(slow);
    }
    setStatus(null);
  }

  if (link) {
    const money = formatMoney(link.units, currency);
    const text = `I sent you ${money} on Kin.${note.trim() ? ` "${note.trim()}"` : ""} Tap to collect it:`;
    return (
      <Screen>
        <Delivered title="Your link is ready" subtitle={`${money} is held safely for 7 days. Whoever opens the link can collect it.`}>
          <div className="flex flex-col gap-2">
            <a href={`https://wa.me/?text=${encodeURIComponent(`${text} ${link.url}`)}`} target="_blank" rel="noreferrer"
              className="flex h-14 items-center justify-center gap-2 rounded-full bg-good font-semibold text-fun-ink active:scale-[0.98]">
              <Ico name="share" /> Send on WhatsApp
            </a>
            <Button variant="soft" onClick={async () => (await share(text, link.url)) === "copied" && setCopied(true)}>
              {copied ? "Link copied ✓" : "Share another way"}
            </Button>
            <Link href="/home" className="grid h-14 place-items-center font-semibold text-muted">Done</Link>
          </div>
        </Delivered>
      </Screen>
    );
  }

  if (status) {
    return (
      <Screen>
        <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">
          <div className="relative">
            <Avatar name={mode === "link" ? "Link" : person?.name} size={88} plain={mode !== "link" && !!person && !person.name} />
            <span className="absolute -inset-2 animate-spin rounded-full border-4 border-brand border-t-transparent" />
          </div>
          <p className="font-display tabular text-6xl leading-none">{formatMoney(units, currency)}</p>
          <p className="text-muted" aria-live="polite">{status}</p>
        </div>
      </Screen>
    );
  }

  return (
    <Screen title="Pay" back="/home">
      <Tabs value={mode} options={MODES} onChange={setMode} />

      {mode === "person" ? (
        picking || !person ? (
          picking ? <PersonPicker onPick={setPerson} /> : <p className="text-sm text-muted">{toAddr ? "Finding them…" : `Finding @${to}…`}</p>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-3 rounded-[28px] border border-line bg-surface p-3">
              <Avatar name={person.name} size={48} plain={!person.name} />
              <span className="flex-1">
                <span className="block text-xs text-muted">To</span>
                <span className="font-semibold">{who}</span>
              </span>
              {!person.name && (
                <button onClick={() => navigator.clipboard.writeText(person.address).then(() => setAddrCopied(true))} aria-label="Copy account code"
                  className="grid size-11 place-items-center rounded-full text-muted active:bg-surface-2">
                  <Ico name={addrCopied ? "check" : "copy"} className={addrCopied ? "text-good" : undefined} />
                </button>
              )}
              <button onClick={() => (setPerson(null), setPicking(true))} className="h-11 rounded-full px-4 text-sm font-semibold text-brand active:bg-brand-soft">
                Change
              </button>
            </div>
            {!person.name && <p className="px-3 text-sm text-muted">Not on Kin yet. Double-check the account code.</p>}
          </div>
        )
      ) : (
        <p className="rounded-[28px] bg-brand-soft px-5 py-4 text-sm">
          For someone not on Kin yet. We&apos;ll hold the money safely and give you a link for WhatsApp. Not collected in 7 days? You can take it back.
        </p>
      )}

      <AmountInput label={`Amount in ${currency}`} value={amount} onChange={setAmount}
        hint={currency !== "USD" && units > 0n ? `≈ ${formatMoney(units, "USD")}` : undefined} />

      <label className="flex flex-col gap-1.5">
        <span className="sr-only">Note</span>
        <input className={`${inputClass} text-center`} placeholder="Add a note" value={note} maxLength={80} onChange={(e) => setNoteText(e.target.value)} />
      </label>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium text-muted">Category</span>
        <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none]" role="radiogroup" aria-label="Category">
          {CATEGORIES.map((c) => (
            <button key={c.id} type="button" role="radio" aria-checked={cat === c.id} onClick={() => setCat(cat === c.id ? null : c.id)}
              className={`flex h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition active:scale-95 ${cat === c.id ? "bg-ink text-bg" : "bg-surface-2 text-muted"}`}>
              <Ico name={c.icon} size={18} /> {c.label}
            </button>
          ))}
        </div>
      </div>

      <ErrorText>{err}</ErrorText>

      <div className="mt-auto pt-2">
        <Button disabled={!ready} onClick={send}>
          {mode === "link" ? (units > 0n ? `Create link for ${formatMoney(units, currency)}` : "Enter an amount") : "Send now"}
        </Button>
      </div>
    </Screen>
  );
}
