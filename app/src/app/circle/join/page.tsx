"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Onboard } from "@/components/core/Onboard";
import { Kinko } from "@/components/kinko/Kinko";
import { Amount, Button, Card, Chip, ErrorText, Screen } from "@/components/ui";
import { useAccount } from "@/lib/chain/account";
import { parseCircleLink } from "@/lib/links/circleLinks";
import { registerMe } from "@/lib/social/contacts";
import { humanError } from "@/lib/chain/errors";
import { formatMoney } from "@/lib/chain/money";
import { circlePhase, getCircle, same, type Circle } from "@/lib/chain/programs";
import { joinCircle } from "@/lib/chain/tx";

// The link is just the circle's id in the URL fragment (#id); anyone may take the next open spot.
const onHash = (cb: () => void) => (addEventListener("hashchange", cb), () => removeEventListener("hashchange", cb));

const every = (s: number) =>
  s === 7 * 86_400 ? "every week" : s === 30 * 86_400 ? "every month" : s % 86_400 === 0 ? `every ${s / 86_400} days` : `every ${Math.round(s / 60)} min`;

export default function JoinCircleLink() {
  const hash = useSyncExternalStore(onHash, () => location.hash, () => null);
  const id = hash ? parseCircleLink(hash) : null;
  const { profile, unlocked } = useAccount();
  const me = profile?.address;
  const router = useRouter();
  const [c, setC] = useState<Circle | null>(null);
  const [phase, setPhase] = useState<"view" | "signup" | "joining">("view");
  const [err, setErr] = useState("");
  const autoJoin = useRef(false);

  const load = (cid = id) => cid && getCircle(cid).then(setC, (e) => setErr(humanError(e)));
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `id` identifies the link
  }, [id]);

  async function join() {
    if (!c) return;
    setErr("");
    setPhase("joining");
    try {
      await joinCircle(c.id);
      void registerMe();
      router.push(`/circle/${c.id}`);
      return;
    } catch (e) {
      setErr(humanError(e));
    }
    await load(); // show the real state (someone may have taken the last spot)
    setPhase("view");
  }

  // Just made an account from this link → join straight away.
  useEffect(() => {
    if (autoJoin.current && me && unlocked && phase === "view" && c) {
      autoJoin.current = false;
      void Promise.resolve().then(join);
    }
  });

  if (hash === null) return <Screen title="Kin">{null}</Screen>;

  if (!id) {
    return (
      <Screen title="Kin">
        <Card>This invite link looks incomplete. Ask your friend to share it again.</Card>
        <Link href="/" className="mt-auto grid h-14 place-items-center rounded-full border border-line font-semibold active:bg-surface-2">Open Kin</Link>
      </Screen>
    );
  }

  if (phase === "signup") {
    return (
      <Screen title="Join the savings circle">
        <Onboard onDone={() => ((autoJoin.current = true), setPhase("view"))} />
      </Screen>
    );
  }

  const mine = c?.members.find((m) => same(m.address, me));
  const status = c ? circlePhase(c) : null;
  const open = c ? c.seats - c.joined : 0;
  const slot = mine ? c!.members.indexOf(mine) : (c?.joined ?? 0);

  let body: ReactNode;
  let action: ReactNode = null;
  if (!c) {
    body = err ? <ErrorText>{err}</ErrorText> : <div className="h-40 w-full animate-pulse rounded-[28px] bg-surface-2" />;
  } else {
    const pot = c.contribution * BigInt(c.seats);
    body = (
      <>
        <Kinko size={110} mood={mine ? "celebrate" : "happy"} />
        <p className="text-lg">{mine ? "You're in the circle" : "You're invited to a savings circle"}</p>
        <Amount value={formatMoney(c.contribution)} />
        <p className="text-muted">{every(c.roundLength)} · each round one person takes home {formatMoney(pot)}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Chip>{c.joined} of {c.seats} spots filled</Chip>
          {(mine || (status === "gathering" && open > 0)) && <Chip tone="brand">Your turn: {slot + 1} of {c.seats}</Chip>}
        </div>
      </>
    );
    if (mine) {
      action = <Link href={`/circle/${c.id}`} className="grid h-14 place-items-center rounded-full bg-brand font-semibold text-brand-ink">Go to circle</Link>;
    } else if (status === "running" || !open) {
      body = <>{body}<p className="text-muted">This circle is full. Ask for a new one.</p></>;
    } else if (!profile) {
      action = (
        <>
          <Button onClick={() => setPhase("signup")}>Create free account to join</Button>
          <p className="text-center text-xs text-muted">Takes 20 seconds. Just your name and one tap.</p>
        </>
      );
    } else {
      action = (
        <>
          <Card className="text-sm text-muted">
            A <b className="text-ink">{formatMoney(c.deposit)}</b> safety deposit keeps everyone honest. It&apos;s returned at the end — or right away if you leave before it starts.
          </Card>
          <Button busy={phase === "joining"} onClick={join}>Put down {formatMoney(c.deposit)} and join</Button>
        </>
      );
    }
  }

  return (
    <Screen title="Savings circle">
      <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">{body}</div>
      <div className="flex flex-col gap-3">
        {c && <ErrorText>{err}</ErrorText>}
        {phase === "joining" && <p className="text-center text-sm text-muted" aria-live="polite">Joining the circle…</p>}
        {action}
        {c && !action && <Link href={profile ? "/home" : "/"} className="grid h-14 place-items-center rounded-full border border-line font-semibold active:bg-surface-2">Open Kin</Link>}
      </div>
    </Screen>
  );
}
