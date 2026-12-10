"use client";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { Loading, MoneyInput, Pad, Sheet, Status, jarMeta, useAction, useLoad, useMe } from "@/components/programs/kit";
import { Celebrate } from "@/components/kinko/Celebrate";
import { Amount, Band, Button, Chip, ErrorText, IconTile, Ring, Row, Screen } from "@/components/ui";
import { toAddress } from "@/lib/chain/chain";
import { savedLook } from "@/lib/ui/kinko";
import { formatMoney, fromLocal } from "@/lib/chain/money";
import { getPot, isJar, potAdds, same, txEvents } from "@/lib/chain/programs";
import { closePot, contributePot } from "@/lib/chain/tx";

export default function JarDetail() {
  const { id: raw } = useParams<{ id: string }>();
  const id = toAddress(raw);
  const me = useMe();
  const router = useRouter();
  const { data, error, reload } = useLoad(async () => {
    const [pot, adds] = await Promise.all([getPot(id!), potAdds(id!).catch(() => [])]);
    return { pot, adds };
  }, id ?? undefined);
  const [amount, setAmount] = useState("");
  const [sheet, setSheet] = useState<"" | "add" | "break">("");
  const [party, setParty] = useState(0n);
  const { busy, status, error: actionError, run } = useAction();

  const missing = <Screen title="Savings jar" back="/jars"><ErrorText>We couldn&apos;t find this jar.</ErrorText></Screen>;
  if (!id) return missing;
  if (!data || !me) return <Screen title="Savings jar" back="/jars">{error ? <ErrorText>{error}</ErrorText> : <Loading />}</Screen>;
  const { pot, adds } = data;
  if (!isJar(pot) || !same(pot.beneficiaries[0], me)) return missing;
  const { name, icon } = jarMeta(pot.id);
  const pct = Number(pot.balance) / Number(pot.target);
  const left = pot.target - pot.balance;

  async function add() {
    const value = fromLocal(amount);
    if (!value) return;
    const ok = await run(async (say) => {
      const sig = await contributePot(pot.id, value);
      say("Into the jar…");
      const paid = (await txEvents(sig).catch(() => [])).find((e) => e.name === "PotPaid");
      return { payout: paid?.name === "PotPaid" ? paid.data.amount : 0n };
    });
    if (ok) {
      setSheet("");
      setAmount("");
      setParty(ok.payout);
      reload();
    }
  }

  async function breakJar() {
    // Breaking the jar closes it for good, so there's nothing to reload.
    if (await run(async () => (await closePot(pot.id), true))) router.push("/jars");
  }

  if (party) {
    return (
      <Celebrate
        open
        title="You've reached your savings goal!"
        amount={formatMoney(party)}
        subtitle={`Great job sticking with it. Your ${name} money is in your balance.`}
        shareText={`I just saved ${formatMoney(party)} for my ${name} on Kin 🎉`}
        card={{ kind: "goal", amount: party, title: name, look: me && savedLook(me) }}
        onClose={() => setParty(0n)}
      />
    );
  }

  return (
    <Screen title={name} back="/jars" wide>
      <Pad className="flex flex-col items-center gap-4 text-center">
        <Ring value={pct} size={220} stroke={16}>
          <span className="flex flex-col items-center">
            <span className="font-display text-6xl tabular leading-none">{Math.floor(pct * 100)}%</span>
            <span className="mt-1 text-[10px] font-semibold uppercase tracking-widest text-muted">Saved</span>
          </span>
        </Ring>
        <p>
          <Amount value={formatMoney(pot.balance)} size="md" />
          <span className="font-display text-2xl text-muted"> / {formatMoney(pot.target)}</span>
        </p>
        {pot.round > 0n ? (
          <Chip tone="good">Goal reached {pot.round > 1n ? `${pot.round}×` : ""} ✓ · saving again</Chip>
        ) : (
          <p className="text-sm text-muted">{formatMoney(left)} to go</p>
        )}
      </Pad>

      <section>
        <Band>Added lately</Band>
        {adds.length ? (
          adds.map((a, i) => (
            <Row
              key={i}
              icon={<IconTile name={icon} />}
              title="Added to jar"
              trail={<span className="font-display text-2xl tabular text-good">+{formatMoney(a.amount)}</span>}
            />
          ))
        ) : (
          <Pad className="py-4"><p className="text-sm text-muted">Every bit you add shows up here.</p></Pad>
        )}
      </section>

      <Pad className="mt-auto flex flex-col gap-2 pt-4">
        <ErrorText>{!sheet && actionError}</ErrorText>
        <Button onClick={() => { setAmount(""); setSheet("add"); }}>Add money</Button>
        {pot.balance > 0n && <Button variant="ghost" onClick={() => setSheet("break")}>Take it out</Button>}
      </Pad>

      <Sheet open={sheet === "add"} onClose={() => !busy && setSheet("")} label="Add money">
        <h2 className="font-display text-3xl">Add money</h2>
        <MoneyInput label="Amount" value={amount} onChange={setAmount} hint={`${formatMoney(left)} fills the jar.`} />
        <ErrorText>{actionError}</ErrorText>
        <Status>{busy && status}</Status>
        <Button onClick={add} busy={busy} disabled={!Number(amount)}>Add to jar</Button>
      </Sheet>
      <Sheet open={sheet === "break"} onClose={() => !busy && setSheet("")} label="Take money out">
        <h2 className="font-display text-3xl">Take {formatMoney(pot.balance)} out?</h2>
        <p className="text-muted">It goes back to your balance and this jar closes. You can start a new one any time.</p>
        <ErrorText>{actionError}</ErrorText>
        <Status>{busy && status}</Status>
        <Button onClick={breakJar} busy={busy}>Take it out</Button>
        <Button variant="ghost" onClick={() => setSheet("")} disabled={busy}>Keep saving</Button>
      </Sheet>
    </Screen>
  );
}
