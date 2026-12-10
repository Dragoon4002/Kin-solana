"use client";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Loading, Pad, Sheet, Status, Who, useAction, useLoad, useMe, useNow } from "@/components/programs/kit";
import { share } from "@/components/core/share";
import type { Mood } from "@/components/kinko/Kinko";
import { AddressKinko } from "@/components/kinko/PersonKinko";
import { Kinko } from "@/components/kinko/Kinko";
import { Amount, Band, Button, Chip, Countdown, ErrorText, Ico, Row, Screen } from "@/components/ui";
import { toAddress, type Address } from "@/lib/chain/chain";
import { circleLinkUrl } from "@/lib/links/circleLinks";
import { recordPayment } from "@/lib/social/contacts";
import { formatMoney } from "@/lib/chain/money";
import { canSettle, circleHistory, circlePhase, getCircle, same, type Circle, type CircleMember, type CirclePhase, type KinEvent } from "@/lib/chain/programs";
import { leaveCircle, payCircle, settleCircle } from "@/lib/chain/tx";

export default function CircleDetail() {
  const { id: raw } = useParams<{ id: string }>();
  const id = toAddress(raw);
  const me = useMe();
  const now = useNow();
  const router = useRouter();
  const { data, error, reload } = useLoad(async () => {
    const [c, history] = await Promise.all([getCircle(id!), circleHistory(id!).catch(() => [])]);
    return { c, history };
  }, me && id ? `${id}.${me}` : undefined); // wait for me: only members see the circle
  const { busy, status, error: actionError, run } = useAction();
  const [inviting, setInviting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [finished, setFinished] = useState(false);

  // Others join and pay from their phones — keep this screen current.
  useEffect(() => {
    if (finished) return;
    const i = setInterval(() => document.visibilityState === "visible" && reload(), 10_000);
    return () => clearInterval(i);
  }, [reload, finished]);

  const missing = <Screen title="Savings circle" back="/circle"><ErrorText>We couldn&apos;t find this circle.</ErrorText></Screen>;
  if (!id) return missing;
  if (finished) {
    return (
      <Screen title="Savings circle" back="/circle">
        <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
          <Kinko size={120} mood="celebrate" />
          <h2 className="font-display text-3xl">Everyone had their turn</h2>
          <p className="text-muted">Safety deposits are back in everyone&apos;s balance.</p>
        </div>
        <Button onClick={() => router.push("/circle")}>Done</Button>
      </Screen>
    );
  }
  if (!data) return <Screen title="Savings circle" back="/circle">{error ? <ErrorText>{error}</ErrorText> : <Loading />}</Screen>;
  const { c, history } = data;
  const mine = c.members.find((m) => same(m.address, me));
  // Only people in the circle see it; invite links go through /circle/join.
  if (!mine) return missing;

  const n = c.seats;
  const phase = circlePhase(c);
  const open = n - c.joined;
  const pot = c.contribution * BigInt(n);
  const turn = c.members[c.round];
  const roundEnds = c.roundStart + c.roundLength;
  const link = circleLinkUrl(c.id);

  async function act(fn: () => Promise<unknown>, after?: () => void) {
    const ok = await run(async () => (await fn(), true));
    if (ok) {
      after?.();
      reload();
    }
  }
  const pay = () => act(() => payCircle(c.id));
  const last = c.round === n - 1; // the last payout closes the circle
  const settle = () =>
    act(() => settleCircle(c.id), () => {
      if (!turn.defaulted) void recordPayment(turn.address, pot);
      if (last) setFinished(true);
    });
  async function leave() {
    if (await run(async () => (await leaveCircle(c.id), true))) router.push("/circle");
  }
  const inviteText = `Join my savings circle on Kin — ${formatMoney(c.contribution)} each round, and everyone takes home ${formatMoney(pot)} once. Tap to join:`;

  let primary: ReactNode = null;
  if (phase === "gathering") {
    primary = <Button onClick={() => { setCopied(false); setInviting(true); }}>Invite to circle</Button>;
  } else if (!mine.paid && !mine.defaulted && !canSettle(c, now)) {
    primary = <Button onClick={pay} busy={busy}>Put in {formatMoney(c.contribution)}</Button>;
  } else if (canSettle(c, now)) {
    primary = <Button onClick={settle} busy={busy}>Pay out turn {c.round + 1}</Button>;
  }

  return (
    <Screen title="Savings circle" back="/circle" wide>
      <Table c={c} phase={phase} me={me} />

      <Pad className="flex flex-col items-center gap-2 text-center">
        {phase === "running" ? (
          now < roundEnds ? (
            <>
              <p className="text-xs font-semibold uppercase tracking-widest text-muted">Round closes in</p>
              <Countdown seconds={roundEnds - now} />
            </>
          ) : (
            <p className="font-semibold">Round is over — time to pay out.</p>
          )
        ) : (
          <p className="text-muted">Starts when everyone joins · {open} {open === 1 ? "spot" : "spots"} open</p>
        )}
      </Pad>

      <section>
        <Band>Turns</Band>
        {c.members.map((m, i) => {
          const past = phase === "running" && i < c.round;
          const isTurn = phase === "running" && i === c.round;
          return (
            <Row
              key={m.address}
              icon={
                <span className={`grid size-9 shrink-0 place-items-center rounded-full text-sm font-bold ${isTurn ? "bg-brand text-brand-ink" : past ? "bg-good/15 text-good" : "bg-surface-2 text-muted"}`}>
                  {past ? <Ico name="check" size={16} /> : i + 1}
                </span>
              }
              title={<Who a={m.address} me={me} />}
              sub={isTurn ? `Takes home ${formatMoney(pot)} this round` : past ? "Had their turn" : `Turn ${i + 1}`}
              trail={<Badge m={m} phase={phase} />}
            />
          );
        })}
        {phase === "gathering" && Array.from({ length: open }, (_, k) => c.joined + k).map((i) => (
          <Row
            key={`open${i}`}
            icon={<span className="grid size-9 shrink-0 place-items-center rounded-full border border-dashed border-line text-sm font-bold text-muted">{i + 1}</span>}
            title={<span className="text-muted">Open spot</span>}
            sub={`Turn ${i + 1} · whoever joins next`}
          />
        ))}
      </section>

      {phase === "gathering" && (
        <Pad>
          <p className="text-sm text-muted">
            Everyone puts down a {formatMoney(c.deposit)} safety deposit so nobody can skip a round. It&apos;s returned at the end.
          </p>
        </Pad>
      )}

      {history.length > 0 && (
        <section>
          <Band>What happened</Band>
          {history.map((e, i) => <Story key={i} e={e} me={me} />)}
        </section>
      )}

      <Pad className="mt-auto flex flex-col gap-2 pt-4">
        <ErrorText>{!inviting && actionError}</ErrorText>
        <Status>{!inviting && busy && status}</Status>
        {primary}
        {phase === "gathering" && <Button variant="ghost" onClick={leave} busy={busy}>Leave and get my deposit back</Button>}
      </Pad>

      <Sheet open={inviting} onClose={() => setInviting(false)} label="Invite to circle">
        <h2 className="font-display text-3xl">Invite to circle</h2>
        <p className="text-muted">
          {open} {open === 1 ? "spot is" : "spots are"} open. Whoever opens the link first takes the next turn.
        </p>
        <a href={`https://wa.me/?text=${encodeURIComponent(`${inviteText} ${link}`)}`} target="_blank" rel="noreferrer"
          className="flex h-14 items-center justify-center gap-2 rounded-full bg-good font-semibold text-fun-ink active:scale-[0.98]">
          <Ico name="share" /> Send on WhatsApp
        </a>
        <Button variant="soft" onClick={async () => (await share(inviteText, link)) === "copied" && setCopied(true)}>
          {copied ? "Link copied ✓" : "Share another way"}
        </Button>
      </Sheet>
    </Screen>
  );
}

/** The circle table: everyone's Kinko seated around the pot, spotlight on whose turn it is. */
function Table({ c, phase, me }: { c: Circle; phase: CirclePhase; me?: Address }) {
  const n = c.seats;
  const size = n <= 6 ? 60 : n <= 10 ? 46 : 34;
  const turn = c.members[c.round];
  const pot = c.contribution * BigInt(n);
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[340px]">
      <div className="absolute inset-[18%] grid place-items-center rounded-full border border-line bg-surface text-center">
        <div className="flex flex-col items-center gap-1 px-4">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-muted">
            {phase === "running" ? `Turn ${c.round + 1} of ${n}` : `${c.joined} of ${n} joined`}
          </p>
          <Amount value={formatMoney(pot)} size="md" />
          {phase === "running" && turn && (
            <p className="max-w-36 truncate text-sm font-semibold text-brand">
              <Who a={turn.address} me={me} you="Your" />{same(turn.address, me) ? "" : "'s"} turn
            </p>
          )}
          {phase === "running" && <p className="text-xs text-muted">{c.paidCount} of {n} put in</p>}
        </div>
      </div>
      {c.members.map((m, i) => {
        const a = (i / n) * 2 * Math.PI - Math.PI / 2;
        const isTurn = phase === "running" && i === c.round;
        const ok = phase === "gathering" || m.paid;
        const mood: Mood = m.defaulted ? "sad" : isTurn ? "celebrate" : ok ? "happy" : "calm";
        return (
          <div
            key={m.address}
            className={`absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center transition ${isTurn ? "z-10 scale-125" : ""} ${m.defaulted ? "opacity-50" : ""}`}
            style={{ left: `${50 + 41 * Math.cos(a)}%`, top: `${50 + 41 * Math.sin(a)}%` }}
          >
            <div className="relative">
              {isTurn && <span aria-hidden className="absolute -inset-3 animate-pulse rounded-full bg-brand/30 blur-md" />}
              <span className={`relative block rounded-full ${isTurn ? "ring-2 ring-brand ring-offset-2 ring-offset-bg" : ""}`}>
                <AddressKinko address={m.address} size={size} mood={mood} />
              </span>
              {(ok || m.defaulted) && (
                <span className={`absolute -bottom-0.5 -right-0.5 grid size-5 place-items-center rounded-full border-2 border-bg text-[10px] font-bold text-fun-ink ${m.defaulted ? "bg-bad" : "bg-good"}`}>
                  {m.defaulted ? "!" : <Ico name="check" size={12} />}
                </span>
              )}
            </div>
            {n <= 8 && (
              <span className="mt-1 max-w-20 truncate text-[11px] font-semibold"><Who a={m.address} me={me} /></span>
            )}
          </div>
        );
      })}
      {phase === "gathering" && Array.from({ length: n - c.joined }, (_, k) => c.joined + k).map((i) => {
        const a = (i / n) * 2 * Math.PI - Math.PI / 2;
        return (
          <div key={`open${i}`} aria-label="Open spot" className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
            style={{ left: `${50 + 41 * Math.cos(a)}%`, top: `${50 + 41 * Math.sin(a)}%` }}>
            <span className="relative block rounded-full border-2 border-dashed border-line opacity-60" style={{ width: size, height: size }}>
              <span className="absolute inset-0 grid place-items-center opacity-40 grayscale"><Kinko size={size - 8} mood="calm" /></span>
            </span>
            {n <= 8 && <span className="mt-1 text-[11px] font-semibold text-muted">Open</span>}
          </div>
        );
      })}
    </div>
  );
}

function Badge({ m, phase }: { m: CircleMember; phase: CirclePhase }) {
  if (m.defaulted) return <Chip tone="bad">Missed a round</Chip>;
  if (phase === "gathering") return <Chip tone="good">Joined</Chip>;
  return m.paid ? <Chip tone="good">Paid ✓</Chip> : <Chip>Not yet</Chip>;
}

function Story({ e, me }: { e: KinEvent; me?: Address }) {
  let line: ReactNode = null;
  if (e.name === "CircleSettled") {
    const who = <Who a={e.data.payee} me={me} />;
    line = e.data.forfeited
      ? <>Turn {e.data.round + 1}&apos;s pot is shared at the end, since {who} missed a round.</>
      : <>Turn {e.data.round + 1}: {who} took home {formatMoney(e.data.amount)} ✓</>;
  } else if (e.name === "CircleDefaulted") {
    line = <>{<Who a={e.data.member} me={me} />} missed turn {e.data.round + 1}. Their deposit covered {formatMoney(e.data.covered)}.</>;
  } else if (e.name === "CircleJoined") {
    line = <>{<Who a={e.data.member} me={me} />} joined</>;
  }
  return line && <Row title={<span className="whitespace-normal text-sm font-medium">{line}</span>} />;
}
