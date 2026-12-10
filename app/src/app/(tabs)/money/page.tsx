"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { MeButton } from "@/components/core/NavBar";
import { Amount, Ico, IconTile, Screen } from "@/components/ui";
import { useRequireAccount } from "@/lib/chain/account";
import { getBalance } from "@/lib/chain/activity";
import type { Address } from "@/lib/chain/chain";
import { formatMoney, getCurrency } from "@/lib/chain/money";
import { usePrivate } from "@/lib/ui/privacy";
import { isJar, listPots } from "@/lib/chain/programs";

/** "₹120 saved · 2 jars", or null when there are no open jars. */
async function jarLine(me: Address): Promise<string | null> {
  const jars = (await listPots(me)).filter(isJar);
  if (!jars.length) return null;
  return `${formatMoney(jars.reduce((a, p) => a + p.balance, 0n))} saved · ${jars.length} ${jars.length === 1 ? "jar" : "jars"}`;
}

export default function Money() {
  const { profile } = useRequireAccount();
  const me = profile?.address;
  const [balance, setBal] = useState<bigint | null>(null);
  const [jars, setJars] = useState<string | null | undefined>(undefined); // undefined = loading
  const [failed, setFailed] = useState(false); // only until the first good balance; later poll misses keep the last value
  const [retry, setRetry] = useState(0);
  const hide = usePrivate();

  useEffect(() => {
    if (!me) return;
    let on = true;
    const tick = () => getBalance(me).then((v) => on && (setBal(v), setFailed(false)), () => on && setFailed(true));
    tick();
    jarLine(me).then((j) => on && setJars(j), () => on && setJars(null));
    const t = setInterval(() => document.visibilityState === "visible" && tick(), 6000); // hidden tabs don't poll
    return () => {
      on = false;
      clearInterval(t);
    };
  }, [me, retry]);

  return (
    <>
      <Screen>
        <header className="flex h-12 items-center">
          <h1 className="flex-1 text-xl font-bold">Money</h1>
          <MeButton name={profile?.name} />
        </header>

        <section className="relative overflow-hidden rounded-[32px] border border-line bg-surface p-6">
          <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 size-48 rounded-full bg-brand/15 blur-2xl" />
          <p className="relative text-sm text-muted">Total balance</p>
          <div className="relative mt-3 min-h-16">
            {balance === null && failed ? (
              <button type="button" onClick={() => (setFailed(false), setRetry((n) => n + 1))} className="flex min-h-11 items-center text-sm font-semibold text-muted active:opacity-70">
                Couldn&apos;t load. Try again.
              </button>
            ) : balance === null ? (
              <div className="h-14 w-52 animate-pulse rounded-2xl bg-surface-2" />
            ) : (
              <Amount value={formatMoney(balance)} size="xl" secret />
            )}
          </div>
          {balance !== null && !hide && getCurrency() !== "USD" && <p className="tabular relative mt-1 text-sm text-muted">{formatMoney(balance, "USD")}</p>}
          {balance === 0n && <p className="relative mt-4 text-sm text-muted">Nothing here yet. Money people send you shows up here.</p>}
        </section>

        <Link href="/jars" className="flex min-h-20 items-center gap-4 rounded-[24px] border border-line bg-surface p-4 transition active:scale-[0.98]">
          <IconTile name="jars" />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">Savings jars</span>
            {jars === undefined ? (
              <span className="mt-1 block h-4 w-32 animate-pulse rounded-full bg-surface-2" />
            ) : (
              <span className={`block truncate text-sm ${jars ? "text-ink" : "text-muted"}`}>{jars ?? "Save toward something big"}</span>
            )}
          </span>
          <Ico name="chevron" className="text-muted" />
        </Link>
      </Screen>
    </>
  );
}
