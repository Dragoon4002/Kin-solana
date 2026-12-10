"use client";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { Loading, MoneyInput, Pad, PotFor, Sheet, Status, Who, WhoAvatar, useAction, useLoad, useMe } from "@/components/programs/kit";
import { share } from "@/components/core/share";
import { Celebrate } from "@/components/kinko/Celebrate";
import { Amount, Band, Button, Chip, ErrorText, Ico, Ring, Row, Screen } from "@/components/ui";
import { toAddress, type Address } from "@/lib/chain/chain";
import { recordPayment } from "@/lib/social/contacts";
import { formatMoney, fromLocal } from "@/lib/chain/money";
import { potLinkUrl } from "@/lib/links/potLinks";
import { getPot, potAdds, potPayouts, same, txEvents } from "@/lib/chain/programs";
import { closePot as closePotTx, contributePot } from "@/lib/chain/tx";

export default function PotDetail() {
  const { id: raw } = useParams<{ id: string }>();
  const id = toAddress(raw);
  const me = useMe();
  const router = useRouter();
  const { data, error, reload } = useLoad(async () => {
    const [pot, payouts, adds] = await Promise.all([getPot(id!), potPayouts(id!).catch(() => []), potAdds(id!).catch(() => [])]);
    return { pot, payouts, adds };
  }, me && id ? id : undefined);
  const [amount, setAmount] = useState("");
  const [sheet, setSheet] = useState<"" | "chip" | "close" | "invite">("");
  const [copied, setCopied] = useState(false);
  const [party, setParty] = useState(0n);
  const { busy, status, error: actionError, run } = useAction();

  if (!id) return <Screen title="Family pot" back="/pot"><ErrorText>We couldn&apos;t find this pot.</ErrorText></Screen>;
  if (!data) return <Screen title="Family pot" back="/pot">{error ? <ErrorText>{error}</ErrorText> : <Loading />}</Screen>;
  const { pot, payouts, adds } = data;
  // Anyone with the link can chip in; only the creator and the people it pays can end it.
  const iGet = pot.beneficiaries.some((b) => same(b, me));
  const canClose = iGet || same(pot.creator, me);
  const split = pot.beneficiaries.length;
  const pct = Number(pot.balance) / Number(pot.target);
  const left = pot.target - pot.balance;
  const link = potLinkUrl(pot.id);
  // Who put in this round, biggest first.
  const thisRound = new Map<Address, bigint>();
  for (const a of adds) if (a.round === pot.round) thisRound.set(a.from, (thisRound.get(a.from) ?? 0n) + a.amount);
  const putIn = [...thisRound].sort((x, y) => (y[1] > x[1] ? 1 : -1));

  async function chipIn() {
    const value = fromLocal(amount);
    if (!value) return;
    const ok = await run(async (say) => {
      const sig = await contributePot(pot.id, value);
      say("Adding it to the pot…");
      const paid = (await txEvents(sig).catch(() => [])).find((e) => e.name === "PotPaid");
      const payout = paid?.name === "PotPaid" ? paid.data.amount : 0n;
      if (payout && split === 1) void recordPayment(pot.beneficiaries[0], payout);
      return { payout };
    });
    if (ok) {
      setSheet("");
      setAmount("");
      setParty(ok.payout);
      reload();
    }
  }

  async function closePot() {
    // Closing ends the pot for good, so there's nothing to reload.
    if (await run(async () => (await closePotTx(pot.id), true))) router.push("/pot");
  }

  const inviteText = "Chip in to our family pot on Kin — it pays out by itself when full. Tap to see it:";

  if (party) {
    return (
      <Celebrate
        open
        title="The pot is full!"
        amount={formatMoney(party)}
        subtitle="It's on its way to them. Everyone chipped in."
        shareText="Our family pot just filled up on Kin 🎉"
        onClose={() => setParty(0n)}
      />
    );
  }

  return (
    <Screen title="Family pot" back="/pot" wide>
      <Pad className="flex flex-col items-center gap-4 text-center">
        <span className="flex items-center gap-2 text-sm text-muted">
          {split === 1 && <WhoAvatar a={pot.beneficiaries[0]} size={28} />} For <PotFor p={pot} me={me} />
        </span>
        <Ring value={pct} size={220} stroke={16}>
          <span className="flex flex-col items-center">
            <span className="font-display text-5xl tabular leading-none">{Math.floor(pct * 100)}%</span>
            <span className="mt-1 text-[10px] font-semibold uppercase tracking-widest text-muted">Filled</span>
          </span>
        </Ring>
        <p>
          <Amount value={formatMoney(pot.balance)} size="md" />
          <span className="font-display text-2xl text-muted"> / {formatMoney(pot.target)}</span>
        </p>
        <p className="text-sm text-muted">
          {formatMoney(left)} to go — then it pays out by itself{split > 1 ? `, split between ${split} people` : ""}.
        </p>
        {payouts.length > 0 && (
          <Chip tone="good">Paid out {payouts.length}× · {formatMoney(payouts.reduce((a, p) => a + p.amount, 0n))} ✓</Chip>
        )}
      </Pad>

      <section>
        <Band>This round</Band>
        {putIn.length ? (
          putIn.map(([m, put]) => (
            <Row
              key={m}
              icon={<WhoAvatar a={m} size={40} />}
              title={<Who a={m} me={me} />}
              trail={<span className="font-display text-2xl tabular text-good">+{formatMoney(put)}</span>}
            />
          ))
        ) : (
          <Pad className="py-4"><p className="text-sm text-muted">No one has chipped in yet this round.</p></Pad>
        )}
      </section>

      <Pad className="mt-auto flex flex-col gap-2 pt-4">
        <ErrorText>{!sheet && actionError}</ErrorText>
        <Button onClick={() => { setAmount(""); setSheet("chip"); }}>Chip in</Button>
        <Button variant="soft" onClick={() => { setCopied(false); setSheet("invite"); }}>Invite family</Button>
        {canClose && pot.balance > 0n && (
          <Button variant="ghost" onClick={() => setSheet("close")}>{iGet && split === 1 ? "Take what's there now" : "Pay out what's there now"}</Button>
        )}
      </Pad>

      <Sheet open={sheet === "chip"} onClose={() => !busy && setSheet("")} label="Chip in">
        <h2 className="font-display text-3xl">Chip in</h2>
        <MoneyInput label="Amount" value={amount} onChange={setAmount} hint={`${formatMoney(left)} fills the pot.`} />
        <ErrorText>{actionError}</ErrorText>
        <Status>{busy && status}</Status>
        <Button onClick={chipIn} busy={busy} disabled={!Number(amount)}>Add to pot</Button>
      </Sheet>
      <Sheet open={sheet === "invite"} onClose={() => setSheet("")} label="Invite family">
        <h2 className="font-display text-3xl">Invite family</h2>
        <p className="text-muted">Anyone with the link can see the pot and chip in.</p>
        <a href={`https://wa.me/?text=${encodeURIComponent(`${inviteText} ${link}`)}`} target="_blank" rel="noreferrer"
          className="flex h-14 items-center justify-center gap-2 rounded-full bg-good font-semibold text-fun-ink active:scale-[0.98]">
          <Ico name="share" /> Send on WhatsApp
        </a>
        <Button variant="soft" onClick={async () => (await share(inviteText, link)) === "copied" && setCopied(true)}>
          {copied ? "Link copied ✓" : "Share another way"}
        </Button>
      </Sheet>
      <Sheet open={sheet === "close"} onClose={() => !busy && setSheet("")} label="Pay out pot">
        <h2 className="font-display text-3xl">{iGet && split === 1 ? "Take" : "Pay out"} {formatMoney(pot.balance)} now?</h2>
        <p className="text-muted">
          {split > 1 ? `It's split between ${split} people and the pot closes.` : "The pot closes after this."} Family can start a new one any time.
        </p>
        <ErrorText>{actionError}</ErrorText>
        <Status>{busy && status}</Status>
        <Button onClick={closePot} busy={busy}>{iGet && split === 1 ? "Take it and close" : "Pay out and close"}</Button>
      </Sheet>
    </Screen>
  );
}
