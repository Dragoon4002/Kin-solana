"use client";
import { useEffect, useRef, useState } from "react";
import { Kinko } from "@/components/kinko/Kinko";
import { Button, ErrorText, Field, inputClass } from "@/components/ui";
import { client, connect, setName, useAccount } from "@/lib/chain/account";
import { loadBloom } from "@/lib/social/bloom";
import { registerMe } from "@/lib/social/contacts";
import { humanError } from "@/lib/chain/errors";
import { HANDLE_RE, nameOf, resolveName } from "@/lib/chain/names";
import { claimName } from "@/lib/chain/tx";

type Step = "name" | "handle";
type Check = "idle" | "checking" | "free" | "taken";

const suggest = (name: string) => name.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20);

/** New account: first name → connect the Phantom app → @handle. Used by welcome and claim screens. */
export function Onboard({ onDone, start = "name" }: { onDone: () => void; start?: Step }) {
  const { profile } = useAccount();
  const [step, setStep] = useState<Step>(start);
  const [first, setFirst] = useState("");
  const [handle, setHandle] = useState("");
  const [check, setCheck] = useState<Check>("idle");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const seq = useRef(0);
  const maybeTaken = useRef<((h: string) => boolean) | null>(null);

  // Taken-names filter: a miss means free with no RPC. Any failure → null → RPC check as before.
  useEffect(() => {
    fetch("/api/names/bloom").then((r) => (r.ok ? r.json() : null)).then((f) => f && (maybeTaken.current = loadBloom(f))).catch(() => {});
  }, []);

  function onHandle(v: string) {
    const h = v.toLowerCase().replace(/^@/, "").replace(/\s/g, "");
    setHandle(h);
    setErr("");
    const n = ++seq.current;
    if (!HANDLE_RE.test(h)) return setCheck("idle");
    if (maybeTaken.current && !maybeTaken.current(h)) return setCheck("free");
    setCheck("checking");
    resolveName(h)
      .then((a) => n === seq.current && setCheck(a ? "taken" : "free"))
      .catch(() => n === seq.current && setCheck("idle"));
  }

  async function createAccount() {
    setBusy(true);
    setErr("");
    try {
      await connect();
      onHandle(suggest(first));
      setStep("handle");
    } catch (e) {
      console.error("connect failed", e, client.wallet.getState().wallets.map((w) => w.name));
      setErr(humanError(e));
    } finally {
      setBusy(false);
    }
  }

  async function saveHandle() {
    if (!profile) return;
    setBusy(true);
    setErr("");
    try {
      await claimName(handle);
      setName(handle);
    } catch (e) {
      console.error("claimName failed", e);
      // Already has a name (e.g. set up earlier) → keep it; name just got taken → say so.
      const existing = await nameOf(profile.address).catch(() => "");
      if (existing) setName(existing);
      else {
        const taken = await resolveName(handle).catch(() => null);
        setErr(taken ? "Someone just took that name. Try another." : humanError(e));
        if (taken) setCheck("taken");
        setBusy(false);
        return;
      }
    }
    setBusy(false);
    void registerMe(); // show up in other people's phonebook right away
    onDone();
  }

  if (step === "handle") {
    const hint = {
      idle: handle && !HANDLE_RE.test(handle) ? "3–20 letters, numbers or _" : "Family finds you by this name.",
      checking: "Checking…",
      free: `@${handle} is yours to take ✓`,
      taken: `@${handle} is taken. Try another.`,
    }[check];
    return (
      <form className="flex flex-1 flex-col gap-4" onSubmit={(e) => (e.preventDefault(), saveHandle())}>
        <h2 className="font-display text-4xl leading-tight">Pick your Kin name</h2>
        <Field label="Your name on Kin" hint={hint}>
          <div className="relative">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted">@</span>
            <input className={`${inputClass} pl-9`} value={handle} onChange={(e) => onHandle(e.target.value)}
              autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={20} autoFocus />
          </div>
        </Field>
        <ErrorText>{err}</ErrorText>
        <div className="mt-auto">
          <Button type="submit" busy={busy} disabled={check !== "free"}>
            {busy ? "Saving" : `Continue as @${handle || "…"}`}
          </Button>
          {busy && <p className="mt-3 text-center text-sm text-muted">Confirm in Phantom, then saving @{handle}…</p>}
        </div>
      </form>
    );
  }

  return (
    <form className="flex flex-1 flex-col gap-4" onSubmit={(e) => (e.preventDefault(), createAccount())}>
      <div className="flex items-end gap-3">
        <Kinko size={56} mood="happy" />
        <h2 className="font-display text-4xl leading-tight">What should family call you?</h2>
      </div>
      <Field label="First name">
        <input className={inputClass} value={first} onChange={(e) => setFirst(e.target.value)} autoComplete="given-name" maxLength={40} autoFocus />
      </Field>
      <p className="text-sm text-muted">Kin works with the Phantom app on this phone. Only you can move your money.</p>
      <ErrorText>{err}</ErrorText>
      <div className="mt-auto">
        <Button type="submit" busy={busy} disabled={!first.trim()}>{busy ? "Connecting" : "Continue with Phantom"}</Button>
        {busy && <p className="mt-3 text-center text-sm text-muted">Confirm in Phantom to continue…</p>}
      </div>
    </form>
  );
}
