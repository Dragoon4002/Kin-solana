"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Choice, Empty, Loading, MoneyInput, Pad, PotFor, Status, Who, WhoAvatar, useAction, useLoad, useMe } from "@/components/programs/kit";
import { PersonPicker, type Person } from "@/components/social/PersonPicker";
import { Band, Button, ErrorText, IconTile, Ring, Row, Screen } from "@/components/ui";
import type { Address } from "@/lib/chain/chain";
import { formatMoney, fromLocal } from "@/lib/chain/money";
import { isJar, listPots, same } from "@/lib/chain/programs";
import { createPot } from "@/lib/chain/tx";

const MAX_FOR = 5;

export default function PotPage() {
  const me = useMe();
  const [creating, setCreating] = useState(false);
  // Savings jars are pots too; they live on /jars.
  const { data, error } = useLoad(() => listPots(me!).then((ps) => ps.filter((p) => !isJar(p))), me);

  if (creating) return <NewPot me={me} onCancel={() => setCreating(false)} />;

  return (
    <Screen title="Family pots" back="/money" wide>
      <Pad>
        <p className="text-muted">Chip in together from anywhere. When the pot is full, it pays out by itself.</p>
        <ErrorText>{error}</ErrorText>
        {!data && !error && <Loading />}
        {data && !data.length && <Empty icon="pot" title="No pots yet" sub="Brothers and sisters abroad, one pot for Mum's monthly costs." />}
      </Pad>
      {!!data?.length && <Band>Your pots</Band>}
      {data?.map((p) => {
        const pct = Number(p.balance) / Number(p.target);
        return (
          <Row
            key={p.id}
            href={`/pot/${p.id}`}
            icon={p.beneficiaries.length > 1 ? <IconTile name="pot" size={44} tone="brand" /> : <WhoAvatar a={p.beneficiaries[0]} size={44} />}
            title={<>For <PotFor p={p} me={me} /></>}
            sub={`${formatMoney(p.balance)} of ${formatMoney(p.target)}`}
            trail={
              <Ring value={pct} size={44} stroke={5}>
                <span className="text-[10px] font-bold tabular">{Math.floor(pct * 100)}%</span>
              </Ring>
            }
          />
        );
      })}
      <Pad className="mt-auto pt-4">
        <Button onClick={() => setCreating(true)}>Start a pot</Button>
      </Pad>
    </Screen>
  );
}

type ForWhom = "some" | "one";

/** Chips of picked people + a picker to add more. */
function People({ list, set, me, label, max }: { list: Address[]; set: (l: Address[]) => void; me?: Address; label: string; max: number }) {
  const [picked, setPicked] = useState<Person | null>(null);
  const [pickerKey, setPickerKey] = useState(0);
  function add() {
    if (picked && !list.some((m) => same(m, picked.address))) set([...list, picked.address]);
    setPicked(null);
    setPickerKey((k) => k + 1);
  }
  return (
    <>
      {list.map((m) => (
        <span key={m} className="flex h-11 items-center gap-2 rounded-full border border-line bg-surface pl-1 pr-2">
          <WhoAvatar a={m} size={32} />
          <span className="text-sm font-medium"><Who a={m} me={me} /></span>
          <button aria-label="Remove" onClick={() => set(list.filter((x) => x !== m))} className="grid size-8 place-items-center text-muted">×</button>
        </span>
      ))}
      <div className="flex w-full items-end gap-2">
        <div className="min-w-0 flex-1"><PersonPicker key={pickerKey} label={label} onPick={setPicked} exclude={new Set(list)} /></div>
        <button onClick={add} disabled={!picked || list.length >= max} className="h-14 rounded-full bg-brand-soft px-5 font-semibold text-brand disabled:opacity-40">Add</button>
      </div>
    </>
  );
}

function NewPot({ me, onCancel }: { me?: Address; onCancel: () => void }) {
  const router = useRouter();
  const [mode, setMode] = useState<ForWhom>("one");
  const [one, setOne] = useState<Person | null>(null);
  const [some, setSome] = useState<Address[]>([]);
  const [target, setTarget] = useState("");
  const { busy, status, error, run } = useAction();
  const value = Number(target) > 0 ? fromLocal(target) : 0n;
  const beneficiaries = mode === "one" ? (one ? [one.address] : []) : some;

  async function create() {
    if (!beneficiaries.length || !value) return;
    // Equal split in basis points; the first person gets the rounding remainder.
    const each = Math.floor(10_000 / beneficiaries.length);
    const bps = beneficiaries.map((_, i) => (i ? each : 10_000 - each * (beneficiaries.length - 1)));
    await run(async () => {
      const { id } = await createPot(value, beneficiaries, bps);
      router.push(`/pot/${id}`);
    });
  }

  return (
    <Screen title="New pot" action={<button onClick={onCancel} className="h-11 px-2 text-muted">Cancel</button>}>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium text-muted">Who is it for?</span>
        <Choice<ForWhom>
          options={[{ value: "one", label: "One person" }, { value: "some", label: "A few people" }]}
          value={mode}
          onChange={setMode}
        />
        {mode === "one" && <PersonPicker label="Person" onPick={setOne} />}
        {mode === "some" && <div className="flex flex-wrap gap-2"><People list={some} set={setSome} me={me} label="Add a person" max={MAX_FOR} /></div>}
        {mode === "some" && some.length > 1 && <p className="text-sm text-muted">Each payout is split equally between {some.length} people (up to {MAX_FOR}).</p>}
      </div>
      <MoneyInput label="Goal each month" value={target} onChange={setTarget} hint="Paid out the moment the pot reaches it." />
      <p className="text-sm text-muted">Once it&apos;s ready, share a link — anyone in the family can chip in.</p>
      <ErrorText>{error}</ErrorText>
      <div className="mt-auto flex flex-col gap-2 pt-4">
        <Status>{busy && status}</Status>
        <Button onClick={create} busy={busy} disabled={!beneficiaries.length || !value}>Start pot</Button>
      </div>
    </Screen>
  );
}
