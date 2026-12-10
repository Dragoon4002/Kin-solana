"use client";
import { useParams } from "next/navigation";
import type { ReactNode } from "react";
import { BILL_FOR, BillActions, BillState, loadBillFor } from "@/components/earmark/bill";
import { Loading, Pad, Who, WhoAvatar, dateLabel, useLoad, useMe } from "@/components/programs/kit";
import { Amount, Band, Card, ErrorText, Ico, IconTile, Row, Screen } from "@/components/ui";
import { toAddress, type Address } from "@/lib/chain/chain";
import { formatMoney } from "@/lib/chain/money";
import { getEscrow, same, ZERO } from "@/lib/chain/programs";

// One bill: what it's for, who pays whom, where it's at, and my next step.

// ponytail: no step dates — paid-out bills close their record, so only open ones load here. Add an indexer for full history.
type Step = { text: ReactNode; done: boolean };

async function loadBill(id: Address) {
  const [e, what] = await Promise.all([getEscrow(id), loadBillFor([id])]);
  return { e, what: what[id] };
}

export default function BillPage() {
  const { id } = useParams<{ id: string }>();
  const me = useMe();
  const bid = toAddress(id);
  const valid = !!bid;
  const { data, error, reload } = useLoad(() => loadBill(bid!), valid && me ? bid : undefined);

  // Only the sender, recipient and approver see a bill.
  const outside = data && ![data.e.from, data.e.to, data.e.approver].some((a) => same(a, me));
  if (!valid || (data && data.e.kind !== "bill") || outside) return <Screen title="Bill" back="/earmark"><ErrorText>We couldn&apos;t find this bill.</ErrorText></Screen>;
  if (!data) return <Screen title="Bill" back="/earmark">{error ? <ErrorText>{error}</ErrorText> : <Loading />}</Screen>;
  const { e, what } = data;
  const f = what ? BILL_FOR[what] : null;

  const steps: Step[] = [
    { text: <><Who a={e.from} me={me} /> set {f ? "it" : "the money"} aside</>, done: true },
    ...(e.approver !== ZERO
      ? [{ text: e.approved ? <><Who a={e.approver} me={me} /> OK&apos;d the bill</> : <>Waiting for <Who a={e.approver} me={me} you="your" />{same(e.approver, me) ? "" : "'s"} OK</>, done: e.approved }]
      : []),
    { text: e.settled ? <>Paid to <Who a={e.to} me={me} you="you" /> ✓</> : <><Who a={e.to} me={me} /> collects it</>, done: e.settled },
  ];

  return (
    <Screen title={f?.label ?? "Bill"} back="/earmark" wide>
      <Pad>
        <Card className="flex flex-col items-center gap-2 py-7 text-center">
          <IconTile name={f?.icon ?? "bill"} size={56} tone="brand" />
          <p className="text-sm text-muted">{f?.label ?? "Bill"} for <Who a={e.to} me={me} you="you" /></p>
          <Amount value={formatMoney(e.amount)} size="xl" />
          <BillState e={e} me={me} />
        </Card>
      </Pad>
      <Band>Who</Band>
      <Row icon={<WhoAvatar a={e.from} size={40} />} title={<Who a={e.from} me={me} />} sub="Set the money aside" />
      <Row icon={<WhoAvatar a={e.to} size={40} />} title={<Who a={e.to} me={me} />} sub="Gets paid — school, landlord, hospital" />
      {e.approver !== ZERO && <Row icon={<WhoAvatar a={e.approver} size={40} />} title={<Who a={e.approver} me={me} />} sub="Checks the bill first" />}
      <Band>What happened</Band>
      <Pad>
        <ol className="flex flex-col gap-4 py-2">
          {steps.map((s, i) => (
            <li key={i} className="flex items-start gap-3">
              <span className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full ${s.done ? "bg-good text-fun-ink" : "border-2 border-line"}`}>
                {s.done && <Ico name="check" size={14} />}
              </span>
              <span className={s.done ? "" : "text-muted"}>{s.text}</span>
            </li>
          ))}
        </ol>
        {!e.settled && e.expiresAt > 0 && (
          <p className="mt-2 text-xs text-muted">If it isn&apos;t paid by {dateLabel(e.expiresAt)}, it can go back to <Who a={e.from} me={me} you="you" />.</p>
        )}
      </Pad>
      <Pad className="mt-auto flex flex-col gap-2 pt-4">
        <BillActions e={e} me={me} onDone={reload} />
      </Pad>
    </Screen>
  );
}
