"use client";
import { useState } from "react";
import { Pad } from "@/components/programs/kit";
import { Avatar, Band, Button, Card, Ico, IconTile, inputClass, Row } from "@/components/ui";
import { CATEGORIES } from "@/lib/ui/categories";
import { shareCard } from "@/lib/ui/shareCard";
import { formatMoney } from "@/lib/chain/money";
import { dueLabel, endOfDay } from "@/lib/social/reminders";
import { shares } from "@/lib/social/split";
import type { Trip, TripExpense, TripSettlement } from "@/lib/social/trips";

const MS_PER_MINUTE = 60_000;

export const isoDay = (ms: number) => new Date(ms - new Date(ms).getTimezoneOffset() * MS_PER_MINUTE).toISOString().slice(0, 10);
export const shortDate = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short" });
export const catOf = (id: string) => CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[CATEGORIES.length - 1];

export function SettleByForm({ settleBy, onSave }: { settleBy: number | null; onSave: (at: number | null) => void }) {
  const [now] = useState(Date.now); // render-stable "today"
  const [date, setDate] = useState(settleBy ? isoDay(settleBy) : "");
  return (
    <>
      <h2 className="text-lg font-bold">Settle by</h2>
      <p className="text-sm text-muted">Everyone gets a nudge if money is still owed after this day.</p>
      <input type="date" className={inputClass} min={isoDay(now)} value={date} onChange={(e) => setDate(e.target.value)} aria-label="Settle by date" />
      {date && <p className="text-sm text-muted">{dueLabel(endOfDay(date))}</p>}
      <Button onClick={() => onSave(endOfDay(date))} disabled={!date}>
        Save date
      </Button>
      {settleBy && (
        <Button variant="ghost" onClick={() => onSave(null)}>
          Remove date
        </Button>
      )}
    </>
  );
}

export function ExpenseDetail({
  expense,
  members,
  me,
  nameOf,
  onRemove,
}: {
  expense: TripExpense;
  members: Trip["members"];
  me: string;
  nameOf: (address: string) => string;
  onRemove: (e: TripExpense) => void;
}) {
  const cat = catOf(expense.category);
  return (
    <>
      <div className="flex items-center gap-3">
        <IconTile name={cat.icon} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-bold">{expense.note || cat.label}</h2>
          <p className="text-sm text-muted">
            {nameOf(expense.payer)} paid · {shortDate(expense.at)}
          </p>
        </div>
        <span className="font-display text-3xl tabular">{formatMoney(BigInt(expense.amount))}</span>
      </div>
      <ul className="flex flex-col gap-2">
        {[...shares(BigInt(expense.amount), expense.participants)].map(([a, v]) => (
          <li key={a} className="flex min-h-11 items-center gap-3">
            <Avatar name={members.find((m) => m.address === a)?.name} size={32} />
            <span className="flex-1 font-medium">{nameOf(a)}</span>
            <span className="tabular text-muted">{formatMoney(v)}</span>
          </li>
        ))}
      </ul>
      {expense.by === me && (
        <Button variant="ghost" onClick={() => onRemove(expense)}>
          Remove expense
        </Button>
      )}
    </>
  );
}

export function AllSettled({ name, expenses }: { name: string; expenses: TripExpense[] }) {
  const share = () => void shareCard({ kind: "settled", amount: expenses.reduce((t, e) => t + BigInt(e.amount), 0n), title: name }, `${name} — all settled on Kin`);
  return (
    <Pad>
      <Card className="flex flex-col items-center gap-2 text-center">
        <IconTile name="celebrate" size={56} tone="brand" />
        <p className="font-display text-3xl">All settled 🎉</p>
        <p className="text-sm text-muted">{expenses.length ? "Nobody owes anybody." : "Add a cost first, then settle here."}</p>
        {expenses.length > 0 && (
          <Button variant="ghost" onClick={share}>
            <span className="inline-flex items-center gap-2"><Ico name="share" /> Share card</span>
          </Button>
        )}
      </Card>
    </Pad>
  );
}

export function SettledList({ settlements, members, nameOf }: { settlements: TripSettlement[]; members: Trip["members"]; nameOf: (address: string) => string }) {
  if (!settlements.length) return null;
  return (
    <section className="mt-2 flex flex-col">
      <Band>Settled</Band>
      <ul className="flex flex-col">
        {settlements.map((s) => (
          <li key={s.hash}>
            <Row
              href={`/details?tx=${s.hash}`}
              icon={<Avatar name={members.find((m) => m.address === s.from)?.name} />}
              title={`${nameOf(s.from)} paid ${nameOf(s.to)}`}
              sub={shortDate(s.at)}
              trail={
                <span className="flex items-center gap-2 font-semibold tabular">
                  {formatMoney(BigInt(s.amount))} <Ico name="check" className="text-good" />
                </span>
              }
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
