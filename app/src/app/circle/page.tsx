"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Choice, Empty, Loading, MoneyInput, Pad, Status, Who, useAction, useLoad, useMe } from "@/components/programs/kit";
import { Band, Button, Card, Chip, ErrorText, Row, Screen } from "@/components/ui";
import { Kinko } from "@/components/kinko/Kinko";
import { formatMoney, fromLocal } from "@/lib/chain/money";
import { circlePhase, listCircles } from "@/lib/chain/programs";
import { createCircle } from "@/lib/chain/tx";

const MAX = 12;

const ROUND_LENGTHS = [
  { value: 7 * 86_400, label: "Weekly" },
  { value: 30 * 86_400, label: "Monthly" },
  { value: 300, label: "5 min (demo)" },
];

export default function CirclePage() {
  const me = useMe();
  const [creating, setCreating] = useState(false);
  const { data, error } = useLoad(() => listCircles(me!), me);

  if (creating) return <NewCircle onCancel={() => setCreating(false)} />;

  return (
    <Screen title="Savings circles" back="/explore" wide>
      <Pad>
        <p className="text-muted">Friends put in the same amount each round. Each round, one person takes it all home.</p>
        <ErrorText>{error}</ErrorText>
        {!data && !error && <Loading />}
        {data && !data.length && <Empty icon="circle" title="No circles yet" sub="Save together like a chit fund or tanda — Kin keeps everyone's turn fair." />}
      </Pad>
      {!!data?.length && <Band>Your circles</Band>}
      {data?.map((c) => {
        const phase = circlePhase(c);
        const turn = c.members[c.round]?.address;
        return (
          <Row
            key={c.id}
            href={`/circle/${c.id}`}
            icon={<Kinko size={44} mood={phase === "running" ? "happy" : "calm"} />}
            title={<>{c.seats} people · {formatMoney(c.contribution)} each</>}
            sub={phase === "running" ? <>Turn {c.round + 1}: <Who a={turn} me={me} /></> : `${formatMoney(c.contribution * BigInt(c.seats))} each turn`}
            trail={phase === "gathering" ? <Chip tone="brand">{c.joined}/{c.seats} joined</Chip> : <Chip tone="good">Live</Chip>}
          />
        );
      })}
      <Pad className="mt-auto pt-4">
        <Button onClick={() => setCreating(true)}>Start a circle</Button>
      </Pad>
    </Screen>
  );
}

function NewCircle({ onCancel }: { onCancel: () => void }) {
  const router = useRouter();
  const [amount, setAmount] = useState("");
  const [length, setLength] = useState(ROUND_LENGTHS[1].value);
  const [seats, setSeats] = useState(4);
  const { busy, status, error, run } = useAction();
  const value = Number(amount) > 0 ? fromLocal(amount) : 0n;
  const n = BigInt(seats);

  async function create() {
    if (!value) return;
    await run(async () => {
      const { id } = await createCircle(value, seats, length);
      router.push(`/circle/${id}`);
    });
  }

  return (
    <Screen title="New circle" action={<button onClick={onCancel} className="h-11 px-2 text-muted">Cancel</button>}>
      <MoneyInput label="Everyone puts in, each round" value={amount} onChange={setAmount} />
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-muted">How often?</span>
        <Choice options={ROUND_LENGTHS} value={length} onChange={setLength} />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-muted">How many people, with you?</span>
        <div className="flex h-14 items-center justify-between rounded-full border border-line bg-surface px-1">
          <button aria-label="Fewer people" onClick={() => setSeats(seats - 1)} disabled={seats <= 2} className="grid size-12 place-items-center text-2xl font-bold disabled:opacity-30">−</button>
          <span className="font-display text-2xl">{seats}</span>
          <button aria-label="More people" onClick={() => setSeats(seats + 1)} disabled={seats >= MAX} className="grid size-12 place-items-center text-2xl font-bold disabled:opacity-30">+</button>
        </div>
        <span className="text-xs text-muted">You take turn 1. Share a link next — friends take the next turns in the order they join.</span>
      </div>
      {value > 0n && (
        <Card className="text-sm text-muted">
          Each round someone takes home <b className="text-ink">{formatMoney(n * value)}</b>. Everyone, you too, puts down a{" "}
          <b className="text-ink">{formatMoney((n - 1n) * value)}</b> safety deposit so nobody can skip a round. It&apos;s returned at the end.
        </Card>
      )}
      <ErrorText>{error}</ErrorText>
      <div className="mt-auto flex flex-col gap-2 pt-4">
        <Status>{busy && status}</Status>
        <Button onClick={create} busy={busy} disabled={!value}>Start circle</Button>
      </div>
    </Screen>
  );
}
