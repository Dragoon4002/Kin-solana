"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { Onboard } from "@/components/core/Onboard";
import { PotFor, WhoAvatar } from "@/components/programs/kit";
import { Button, Card, ErrorText, IconTile, Screen } from "@/components/ui";
import { useAccount } from "@/lib/chain/account";
import { registerMe } from "@/lib/social/contacts";
import { humanError } from "@/lib/chain/errors";
import { formatMoney } from "@/lib/chain/money";
import { parsePotLink } from "@/lib/links/potLinks";
import { getPot, type Pot } from "@/lib/chain/programs";

// The link is just the pot's id in the URL fragment (#id): anyone can chip in, nothing to join.
const onHash = (cb: () => void) => (addEventListener("hashchange", cb), () => removeEventListener("hashchange", cb));

export default function PotLink() {
  const hash = useSyncExternalStore(onHash, () => location.hash, () => null);
  const id = hash ? parsePotLink(hash) : null;
  const { profile } = useAccount();
  const me = profile?.address;
  const [pot, setPot] = useState<Pot | null>(null);
  const [signup, setSignup] = useState(false);
  const [err, setErr] = useState("");
  const router = useRouter();

  useEffect(() => {
    if (id) getPot(id).then(setPot, (e) => setErr(humanError(e)));
  }, [id]);

  // Already signed in → straight to the pot.
  useEffect(() => {
    if (me && id) router.replace(`/pot/${id}`);
  }, [me, id, router]);

  if (hash === null) return <Screen title="Kin">{null}</Screen>;

  if (!id) {
    return (
      <Screen title="Kin">
        <Card>This link looks incomplete. Ask for it to be shared again.</Card>
        <Link href="/" className="mt-auto grid h-14 place-items-center rounded-full border border-line font-semibold active:bg-surface-2">Open Kin</Link>
      </Screen>
    );
  }

  if (signup) {
    return (
      <Screen title="Family pot">
        <Onboard onDone={() => (void registerMe(), router.push(`/pot/${id}`))} />
      </Screen>
    );
  }

  let body: ReactNode;
  if (!pot) {
    body = err ? <ErrorText>{err}</ErrorText> : <div className="h-40 w-full animate-pulse rounded-[28px] bg-surface-2" />;
  } else {
    body = (
      <>
        <span className="grid size-28 place-items-center rounded-full bg-brand-soft"><IconTile name="pot" size={72} tone="brand" /></span>
        <p className="text-lg">Your family is chipping in to a pot</p>
        <h2 className="font-display text-3xl leading-snug">For <PotFor p={pot} /></h2>
        <div className="flex flex-wrap justify-center gap-1">
          {pot.beneficiaries.map((b) => <WhoAvatar key={b} a={b} size={40} />)}
        </div>
        <p className="text-muted">
          {formatMoney(pot.balance)} of {formatMoney(pot.target)} · it pays out by itself when full
          {pot.beneficiaries.length > 1 ? `, split between ${pot.beneficiaries.length} people` : ""}.
        </p>
      </>
    );
  }

  return (
    <Screen title="Kin">
      <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">{body}</div>
      <div className="flex flex-col gap-3">
        {pot && !profile && (
          <>
            <Button onClick={() => setSignup(true)}>Create free account to chip in</Button>
            <p className="text-center text-xs text-muted">Takes 20 seconds. Just your name and one tap.</p>
          </>
        )}
        {err && <Link href="/" className="grid h-14 place-items-center rounded-full border border-line font-semibold active:bg-surface-2">Open Kin</Link>}
      </div>
    </Screen>
  );
}
