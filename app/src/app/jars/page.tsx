"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Empty, Loading, MoneyInput, Pad, Status, jarKey, jarMeta, setMeta, useAction, useLoad, useMe } from "@/components/programs/kit";
import { Amount, Band, Button, Chip, ErrorText, Field, Ico, IconTile, Ring, Row, Screen, inputClass } from "@/components/ui";
import type { IconName } from "@/lib/ui/icons";
import type { Address } from "@/lib/chain/chain";
import { formatMoney, fromLocal } from "@/lib/chain/money";
import { isJar, listPots } from "@/lib/chain/programs";
import { createPot } from "@/lib/chain/tx";

// Savings jars: a pot where I'm the only beneficiary. When the jar hits its goal,
// the pot pays the goal back to me (PotPaid) — that's the "goal reached" moment.

export default function JarsPage() {
  const me = useMe();
  const [creating, setCreating] = useState(false);
  const { data, error } = useLoad(() => listPots(me!).then((ps) => ps.filter(isJar)), me);

  if (creating) return <NewJar me={me} onCancel={() => setCreating(false)} />;
  const saved = data?.reduce((a, p) => a + p.balance, 0n) ?? 0n;

  return (
    <Screen title="Savings jars" back="/money" wide>
      <Pad className="flex flex-col items-center gap-2 text-center">
        <p className="text-xs font-semibold uppercase tracking-widest text-muted">Saved so far</p>
        {data ? <Amount value={formatMoney(saved)} size="xl" /> : <span className="h-14 w-40 animate-pulse rounded-2xl bg-surface-2" />}
        <ErrorText>{error}</ErrorText>
      </Pad>
      {!data && !error && <Loading />}
      {data && !data.length && <Empty icon="jars" title="No jars yet" sub="Saving for a bike, a trip or a phone? Give it a jar and watch it fill." />}
      {!!data?.length && <Band>Your jars</Band>}
      {data?.map((p) => {
        const { name, icon } = jarMeta(p.id);
        const pct = Number(p.balance) / Number(p.target);
        return (
          <Row
            key={p.id}
            href={`/jars/${p.id}`}
            icon={<IconTile name={icon} />}
            title={name}
            sub={p.round > 0n ? <Chip tone="good">Goal reached ✓</Chip> : `${formatMoney(p.balance)} of ${formatMoney(p.target)}`}
            trail={
              <Ring value={pct} size={44} stroke={5}>
                <span className="text-[10px] font-bold tabular">{Math.floor(pct * 100)}%</span>
              </Ring>
            }
          />
        );
      })}
      <Pad className="mt-auto pt-4">
        <Button onClick={() => setCreating(true)}>New jar</Button>
      </Pad>
    </Screen>
  );
}

const GOALS: [IconName, string][] = [
  ["jars", "Savings"], ["travel", "Travel"], ["education", "Study"], ["gifts", "Gifts"], ["rent", "Home"], ["shopping", "Shopping"], ["other", "Other"],
];

function NewJar({ me, onCancel }: { me?: Address; onCancel: () => void }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [icon, setIcon] = useState<IconName>("jars");
  const [goal, setGoal] = useState("");
  const { busy, status, error, run } = useAction();
  const value = Number(goal) > 0 ? fromLocal(goal) : 0n;
  const n = name.trim();

  async function create() {
    if (!me || !n || !value) return;
    await run(async () => {
      const { id } = await createPot(value, [me], [10_000]);
      setMeta(jarKey(id), { name: n, emoji: icon }); // `emoji` key kept so old jars still load
      router.push(`/jars/${id}`);
    });
  }

  return (
    <Screen title="New jar" action={<button onClick={onCancel} className="h-11 px-2 text-muted">Cancel</button>}>
      <div className="self-center"><IconTile name={icon} size={96} tone="brand" /></div>
      <div className="flex flex-wrap justify-center gap-2" role="radiogroup" aria-label="Pick an icon">
        {GOALS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={k === icon}
            aria-label={label}
            onClick={() => setIcon(k)}
            className={`grid size-12 place-items-center rounded-2xl transition active:scale-95 ${k === icon ? "bg-ink text-bg" : "bg-surface-2 text-ink"}`}
          >
            <Ico name={k} />
          </button>
        ))}
      </div>
      <Field label="What are you saving for?">
        <input className={inputClass} placeholder="New bike" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} />
      </Field>
      <MoneyInput label="Goal" value={goal} onChange={setGoal} hint="When the jar is full, the money lands in your balance." />
      <ErrorText>{error}</ErrorText>
      <div className="mt-auto flex flex-col gap-2 pt-4">
        <Status>{busy && status}</Status>
        <Button onClick={create} busy={busy} disabled={!n || !value}>Start saving</Button>
      </div>
    </Screen>
  );
}
