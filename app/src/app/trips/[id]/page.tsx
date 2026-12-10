"use client";
import { useParams } from "next/navigation";
import { useState } from "react";
import type { Address } from "@/lib/chain/chain";
import { Empty, Loading, Pad, Sheet, Status, useLoad, useMe } from "@/components/programs/kit";
import { PersonPicker, type Person } from "@/components/social/PersonPicker";
import { AddExpense, type NewExpense } from "@/components/trips/AddExpense";
import { Avatars } from "@/components/trips/bits";
import { Avatar, Button, Chip, ErrorText, Ico, IconTile, Row, Screen, Tabs } from "@/components/ui";
import { isUnlocked, readToken } from "@/lib/chain/account";
import { recordPayment } from "@/lib/social/contacts";
import { humanError } from "@/lib/chain/errors";
import { formatMoney } from "@/lib/chain/money";
import { canRemind } from "@/lib/social/reminders";
import { balances, settleUp, shares, type Transfer } from "@/lib/social/split";
import { addExpense, addTripMember, getTrip, pendingSettlements, remindTrip, removeExpense, setSettleBy, settleTrip, syncSettlements, type TripExpense } from "@/lib/social/trips";
import { sendDollars } from "@/lib/chain/tx";
import { usePoll } from "@/app/usePoll";
import { AllSettled, catOf, ExpenseDetail, SettleByForm, SettledList, shortDate } from "./parts";

type Tab = "expenses" | "balances" | "settle";
const POLL_MS = 10_000;

export default function TripPage() {
  const { id } = useParams<{ id: string }>();
  const me = useMe();
  const { data, error, reload } = useLoad(async () => {
    await syncSettlements(id);
    // Server answers 404 to non-members: show "couldn't find", not "try again".
    const trip = await getTrip(id).catch((e: Error) => (/ 404$/.test(e.message) ? null : Promise.reject(e)));
    return { trip, pending: pendingSettlements(id, me!) };
  }, me && id);
  const [tab, setTab] = useState<Tab>("expenses");
  const [sheet, setSheet] = useState<"add" | "member" | "date" | TripExpense | null>(null);
  const [adds, setAdds] = useState<TripExpense[]>([]); // optimistic, until the server has them
  const [dels, setDels] = useState<string[]>([]);
  const [err, setErr] = useState("");
  const [progress, setProgress] = useState("");
  const [paidTo, setPaidTo] = useState<string[]>([]);
  const [nudged, setNudged] = useState<string[]>([]); // debtors I just reminded
  const [now] = useState(Date.now); // render-stable "today"

  // Friends add costs and pay from their phones — keep this current (never prompts the wallet).
  usePoll(() => (isUnlocked() || readToken()) && reload(), POLL_MS);

  if (!data?.trip || !me)
    return (
      <Screen title="Trip" back="/trips">
        {error ? <ErrorText>We couldn&apos;t open this trip right now. Try again soon.</ErrorText> : data ? <ErrorText>We couldn&apos;t find this trip.</ErrorText> : <Loading />}
      </Screen>
    );

  const { trip } = data;
  const members = [...trip.members].sort((a, b) => Number(b.address === me) - Number(a.address === me));
  const nameOf = (a: string) => (a === me ? "You" : `@${members.find((m) => m.address === a)?.name || "friend"}`);
  const expenses = [...adds.filter((a) => !trip.expenses.some((e) => e.id === a.id)), ...trip.expenses].filter((e) => !dels.includes(e.id));
  const settlements = [...data.pending.filter((p) => !trip.settlements.some((s) => s.hash === p.hash)), ...trip.settlements];
  const bal = balances(
    members.map((m) => m.address),
    expenses.map((e) => ({ payer: e.payer, amount: BigInt(e.amount), participants: e.participants })),
    settlements.map((s) => ({ from: s.from, to: s.to, amount: BigInt(s.amount) })),
  );
  const plan = settleUp(bal);
  const mine = plan.filter((t) => t.from === me);
  const paying = !!progress;

  async function onAdd(e: NewExpense) {
    const temp: TripExpense = { id: `new-${Date.now()}`, ...e, participants: [...e.participants].sort(), amount: e.amount.toString(), at: Date.now(), by: me! };
    setSheet(null);
    setErr("");
    setAdds((a) => [temp, ...a]);
    try {
      const { id: eid } = await addExpense(id, e);
      setAdds((a) => a.map((x) => (x === temp ? { ...x, id: eid } : x)));
      reload();
    } catch (x) {
      setAdds((a) => a.filter((y) => y !== temp));
      setErr(humanError(x));
    }
  }

  async function onRemove(e: TripExpense) {
    setSheet(null);
    setDels((d) => [...d, e.id]);
    try {
      await removeExpense(id, e.id);
      reload();
    } catch (x) {
      setDels((d) => d.filter((y) => y !== e.id));
      setErr(humanError(x));
    }
  }

  async function onMember(p: Person | null) {
    if (!p) return;
    setSheet(null);
    setErr("");
    try {
      await addTripMember(id, p.address);
      reload();
    } catch (x) {
      setErr(humanError(x));
    }
  }

  async function remind(from: string) {
    setErr("");
    setNudged((n) => [...n, from]);
    try {
      await remindTrip(id, from as Address);
    } catch (x) {
      if (String(x).includes("429")) return; // reminded recently — keep "Reminded"
      setNudged((n) => n.filter((y) => y !== from));
      setErr(humanError(x));
    }
  }

  async function onSettleBy(at: number | null) {
    setSheet(null);
    setErr("");
    try {
      await setSettleBy(id, at);
      reload();
    } catch (x) {
      setErr(humanError(x));
    }
  }

  /** Pay each transfer in turn; stop at the first failure (earlier ones stay paid and recorded). */
  async function pay(list: Transfer[]) {
    setErr("");
    for (const [i, t] of list.entries()) {
      const step = list.length > 1 ? ` ${i + 1} of ${list.length}` : "";
      setProgress(isUnlocked() ? `Paying ${nameOf(t.to)}…${step}` : "Confirm in the pop-up…");
      try {
        const hash = await sendDollars(t.to as Address, t.amount);
        setProgress(`Updating the trip…${step}`);
        await settleTrip(id, t.to as Address, t.amount, hash);
        void recordPayment(t.to as Address, t.amount);
        setPaidTo((p) => [...p, `${t.to}:${t.amount}`]);
      } catch (x) {
        setErr(humanError(x));
        break;
      }
    }
    setProgress("");
    reload();
  }

  const open = sheet && typeof sheet === "object" ? sheet : null;

  return (
    <Screen
      title={trip.name}
      back="/trips"
      wide
      action={
        <button onClick={() => setSheet("member")} aria-label="Add someone" className="grid size-11 place-items-center rounded-full bg-surface-2 active:scale-95">
          <Ico name="invite" />
        </button>
      }
    >
      <Pad className="flex items-center gap-3">
        <Avatars people={members} size={32} max={7} />
        <span className="text-sm text-muted">{members.length} people</span>
        <button
          onClick={() => setSheet("date")}
          className="ml-auto flex h-11 items-center gap-1.5 rounded-full bg-surface-2 px-4 text-sm font-semibold active:scale-95"
        >
          {trip.settleBy ? (
            <span className={plan.length && now > trip.settleBy ? "text-bad" : "text-ink"}>
              Settle by {shortDate(trip.settleBy)}
            </span>
          ) : (
            <span className="text-muted">+ Settle-by date</span>
          )}
        </button>
      </Pad>
      <Pad>
        <Tabs value={tab} onChange={setTab} options={[["expenses", "Expenses"], ["balances", "Balances"], ["settle", "Settle up"]] as const} />
      </Pad>
      {err && <Pad><ErrorText>{err}</ErrorText></Pad>}

      {tab === "expenses" && (
        <>
          {!expenses.length && <Empty icon="trip" title="No costs yet" sub="Add what you spend. We'll work out who owes whom." />}
          <ul className="flex flex-col">
            {expenses.map((e) => {
              const cat = catOf(e.category);
              const my = shares(BigInt(e.amount), e.participants).get(me) ?? 0n;
              const saving = e.id.startsWith("new-");
              return (
                <li key={e.id}>
                  <Row
                    onClick={saving ? undefined : () => setSheet(e)}
                    icon={<IconTile name={cat.icon} />}
                    title={e.note || cat.label}
                    sub={`${nameOf(e.payer)} paid ${formatMoney(BigInt(e.amount))} · split ${e.participants.length} ${e.participants.length === 1 ? "way" : "ways"}`}
                    trail={
                      <span className="text-right text-sm">
                        <span className="block text-muted">{saving ? "Saving…" : "Your share"}</span>
                        <span className="block font-semibold tabular">{my ? formatMoney(my) : "—"}</span>
                      </span>
                    }
                  />
                </li>
              );
            })}
          </ul>
          <Pad className="mt-auto pt-2">
            <Button onClick={() => setSheet("add")}>Add expense</Button>
          </Pad>
        </>
      )}

      {tab === "balances" && (
        <ul className="flex flex-col">
          {members.map((m) => {
            const v = bal.get(m.address) ?? 0n;
            return (
              <li key={m.address}>
                <Row
                  icon={<Avatar name={m.name} />}
                  title={nameOf(m.address)}
                  sub={v > 0n ? "Gets back" : v < 0n ? "Owes" : "All square"}
                  trail={<span className={`font-display text-2xl tabular ${v > 0n ? "text-good" : v < 0n ? "text-bad" : "text-muted"}`}>{formatMoney(v < 0n ? -v : v)}</span>}
                />
              </li>
            );
          })}
        </ul>
      )}

      {tab === "settle" && (
        <>
          {!plan.length ? (
            <AllSettled name={trip.name} expenses={expenses} />
          ) : (
            <>
              {mine.length > 0 && (
                <Pad className="flex flex-col gap-2">
                  <Button onClick={() => pay(mine)} busy={paying}>
                    Pay all I owe ({mine.length})
                  </Button>
                  <Status>{progress}</Status>
                </Pad>
              )}
              <ul className="flex flex-col">
                {plan.map((t) => (
                  <li key={`${t.from}-${t.to}`}>
                    <Row
                      icon={<Avatar name={members.find((m) => m.address === t.from)?.name} />}
                      title={`${nameOf(t.from)} ${t.from === me ? "pay" : "pays"} ${nameOf(t.to)}`}
                      sub={t.from === me ? formatMoney(t.amount) : `${formatMoney(t.amount)} · Waiting for ${nameOf(t.from)}`}
                      trail={
                        t.to === me ? (
                          !nudged.includes(t.from) && canRemind(trip.reminders.find((r) => r.from === t.from && r.to === me)?.at) ? (
                            <button onClick={() => remind(t.from)} className="h-11 rounded-full bg-brand-soft px-5 text-sm font-semibold text-brand active:scale-95">
                              Remind
                            </button>
                          ) : (
                            <Chip>Reminded ✓</Chip>
                          )
                        ) : t.from === me ? (
                          paidTo.includes(`${t.to}:${t.amount}`) ? (
                            <Chip tone="good">Paid ✓</Chip>
                          ) : (
                            <button
                              onClick={() => pay([t])}
                              disabled={paying}
                              className="h-11 rounded-full bg-brand px-5 text-sm font-semibold text-brand-ink active:scale-95 disabled:opacity-40"
                            >
                              Pay
                            </button>
                          )
                        ) : undefined
                      }
                    />
                  </li>
                ))}
              </ul>
            </>
          )}
          <SettledList settlements={settlements} members={members} nameOf={nameOf} />
        </>
      )}

      <Sheet open={sheet !== null} onClose={() => setSheet(null)} label={sheet === "add" ? "Add expense" : sheet === "date" ? "Settle by" : sheet === "member" ? "Add someone to the trip" : "Expense details"}>
        {sheet === "add" && <AddExpense members={members} me={me} onAdd={onAdd} />}
        {sheet === "date" && <SettleByForm settleBy={trip.settleBy} onSave={onSettleBy} />}
        {sheet === "member" && (
          <>
            <h2 className="text-lg font-bold">Add someone to the trip</h2>
            <PersonPicker label="Who's joining?" onPick={onMember} exclude={new Set(members.map((m) => m.name))} />
          </>
        )}
        {open && <ExpenseDetail expense={open} members={members} me={me} nameOf={nameOf} onRemove={onRemove} />}
      </Sheet>
    </Screen>
  );
}
