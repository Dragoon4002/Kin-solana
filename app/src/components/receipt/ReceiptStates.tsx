"use client";
// Receipt screen states with nothing to print: the empty printer slot + a message (details/Proof.tsx).
import Link from "next/link";
import type { ReactNode } from "react";
import { Screen } from "@/components/ui";
import { formatMoney } from "@/lib/chain/money";
import type { Receipt } from "./ReceiptTicket";

/** The empty printer with a message under it: loading, not found, didn't go through. */
function EmptySlot({ back, busy, children }: { back: string; busy?: boolean; children: ReactNode }) {
  return (
    <Screen wide back={back} title="Receipt">
      <div className="kt-printer px-4" aria-busy={busy}>
        <div aria-hidden className="kt-slot" />
        <div className="kin-rise flex flex-col items-center gap-3 px-4 pt-10 text-center text-muted">{children}</div>
      </div>
    </Screen>
  );
}

/** While the payment loads: the empty slot and "Printing receipt in a sec". Then render ReceiptTicket (it prints). */
export function ReceiptTicketLoading({ back = "/home" }: { back?: string }) {
  return (
    <EmptySlot back={back} busy>
      <span aria-hidden className="inline-block size-7 animate-spin rounded-full border-2 border-current border-t-transparent" />
      <span className="font-mono text-sm" role="status">Printing receipt in a sec</span>
    </EmptySlot>
  );
}

/** No payment with this ID: nothing to print. */
export function ReceiptTicketMissing({ back = "/activity" }: { back?: string }) {
  return (
    <EmptySlot back={back}>
      <span className="font-mono text-sm font-bold tracking-[0.2em] text-ink">RECEIPT NOT FOUND</span>
      <span className="text-sm">We couldn&apos;t find this receipt. Your money is safe.</span>
    </EmptySlot>
  );
}

/** The payment didn't go through: no receipt, money not moved; Try again reopens Pay with the same person + amount. */
export function ReceiptTicketFailed({ r, note = "", back = "/home" }: { r: Receipt; note?: string; back?: string }) {
  const to = r.to.startsWith("@") ? r.to.slice(1) : r.toA;
  const again = to ? `/send?${new URLSearchParams({ to, amt: r.amount.toString(), ...(note ? { note } : {}) })}` : "/send";
  return (
    <EmptySlot back={back}>
      <span className="kin-shake grid size-14 place-items-center rounded-full bg-bad/15 text-2xl font-bold text-bad" aria-hidden>!</span>
      <span className="font-mono text-sm font-bold tracking-[0.2em] text-ink">DIDN&apos;T GO THROUGH</span>
      <span className="text-sm">Money not moved. Nothing left your balance.</span>
      {/* A reverted payment moved nothing, so its amount may be unknown (0): then skip the line. */}
      {r.amount > 0n && (
        <span className="mt-2 rounded-2xl bg-surface-2 px-4 py-3 text-sm text-ink">
          Sending <b>{formatMoney(r.amount)}</b> to <b>{r.to}</b>
        </span>
      )}
      <Link href={again} className="mt-4 grid h-14 w-full place-items-center rounded-full bg-brand font-semibold text-brand-ink active:scale-[0.98]">
        Try again
      </Link>
    </EmptySlot>
  );
}
