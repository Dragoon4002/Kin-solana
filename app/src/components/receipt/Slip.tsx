"use client";
// The printed-ticket model for every money moment, not just payments (approved in /demo Section E). Same paper /
// slot / print / tear as ReceiptTicket (kt-*, kd-stamp in globals.css).
// ponytail: Slip copies ReceiptTicket's shell markup; extract one shared shell there if they drift.
import { ChevronsDown } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { CountUp } from "./motion";
import { READY_MS, useTearOff } from "./useTearOff";

/** The big amount counts up as it comes out of the slot (~0.8 s into the feed). */
export const AMOUNT_COUNT_DELAY_MS = 780;
export const AMOUNT_COUNT_MS = 420;

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function Tear({ root, onTear, onPull }: { root: RefObject<HTMLElement | null>; onTear: () => void; onPull: () => void }) {
  useTearOff(root, onTear, onPull);
  return null;
}

/** A slip printing out of the slot. `onTear` set = pull down to tear it off (leave); unset = it just prints. */
export function Slip({ label, onTear, children }: { label: string; onTear?: () => void; children: ReactNode }) {
  const printer = useRef<HTMLDivElement>(null);
  const [landed, setLanded] = useState(false);
  const [pulled, setPulled] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setLanded(true), reduced() ? 0 : READY_MS + 250);
    return () => clearTimeout(t);
  }, []);
  return (
    <div ref={printer} className="kt-printer">
      <div aria-hidden className="kt-slot" />
      <div className="kt-feed">
        <div className="kt-paper" role="group" tabIndex={onTear ? 0 : undefined} aria-label={label}>
          <div aria-hidden className="kt-shadow" />
          <div aria-hidden className="kt-lead" />
          <article className="kt-sheet flex flex-col items-center gap-4 px-5 pb-10 pt-9 text-center">{children}</article>
        </div>
        <div aria-hidden className="kt-perf" />
        <div aria-hidden className="kt-stub" />
        {onTear && (
          <span aria-hidden data-on={landed && !pulled} className="kt-hint">
            Pull down to tear off <ChevronsDown size={12} strokeWidth={2.5} />
          </span>
        )}
      </div>
      {onTear && <Tear root={printer} onTear={onTear} onPull={() => setPulled(true)} />}
    </div>
  );
}

/** The empty slot with a spinner and what's happening: the slip prints once it's done. */
export function SlotWait({ title, text, children }: { title?: string; text: string; children?: ReactNode }) {
  return (
    <div className="kt-printer" aria-busy>
      <div aria-hidden className="kt-slot" />
      <div className="kin-rise flex flex-col items-center gap-3 px-4 pt-10 text-center text-muted">
        <span aria-hidden className="inline-block size-7 animate-spin rounded-full border-2 border-current border-t-transparent" />
        {title && <span className="font-display tabular text-5xl text-ink">{title}</span>}
        <span className="font-mono text-sm" role="status">{text}</span>
        {children}
      </div>
    </div>
  );
}

/** Empty slot with a message: link incomplete, couldn't load, not valid. */
export function SlotNote({ title, children, bad }: { title: string; children: ReactNode; bad?: boolean }) {
  return (
    <div className="kt-printer">
      <div aria-hidden className="kt-slot" />
      <div className="kin-rise flex flex-col items-center gap-3 px-4 pt-10 text-center text-muted">
        {bad && <span className="kin-shake grid size-14 place-items-center rounded-full bg-bad/15 text-2xl font-bold text-bad" aria-hidden>!</span>}
        <span className="font-mono text-sm font-bold tracking-[0.2em] text-ink">{title}</span>
        <span className="text-sm">{children}</span>
      </div>
    </div>
  );
}

export const Dash = () => <hr aria-hidden className="kt-dash" />;
export const Label = ({ children }: { children: ReactNode }) => <span className="kt-label">{children}</span>;

/** Big amount that counts up as it leaves the slot. */
export function Big({ value, format, label, unit, delay = AMOUNT_COUNT_DELAY_MS }: { value: number; format: (n: number) => string; label?: string; unit?: string; delay?: number }) {
  return (
    <div className="flex flex-col items-center gap-2">
      {label && <Label>{label}</Label>}
      <span className="flex items-baseline gap-1.5">
        <span className="text-5xl font-bold tracking-tight tabular-nums"><CountUp value={value} format={format} delay={delay} ms={AMOUNT_COUNT_MS} /></span>
        {unit && <span className="font-mono text-sm font-bold text-[var(--kt-muted)]">{unit}</span>}
      </span>
    </div>
  );
}

/** Label over a value, centered (TO / OPENS / EXPIRES). */
export function Field({ k, v, sub }: { k: string; v: ReactNode; sub?: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-1 px-2">
      <Label>{k}</Label>
      <span className="max-w-full truncate font-mono text-sm font-bold">{v}</span>
      {sub && <span className="font-mono text-[11px] text-[var(--kt-muted)]">{sub}</span>}
    </div>
  );
}

/** Two fields side by side with the dashed divider between (like TO | FROM). */
export const Cols = ({ children }: { children: ReactNode }) => <div className="kt-cols grid w-full grid-cols-2">{children}</div>;

/** Rubber stamp over the paper (status): lands with a thump after the print. */
export function Stamp({ children, tone = "ink" }: { children: ReactNode; tone?: "ink" | "good" | "bad" | "warn" }) {
  const c = { ink: "text-[var(--kt-ink)]", good: "text-[var(--kt-good)]", bad: "text-[#b3412e]", warn: "text-[#9a6a00]" }[tone];
  return <span className={`kd-stamp inline-block -rotate-6 rounded-lg border-[3px] border-current px-3 py-1 font-mono text-sm font-bold tracking-[0.2em] ${c}`}>{children}</span>;
}

/** Mono countdown in four boxes (DAYS : HRS : MIN : SEC). */
export function TicketCountdown({ seconds }: { seconds: number }) {
  const s = Math.max(0, Math.floor(seconds));
  const parts = [[Math.floor(s / 86400), "DAYS"], [Math.floor((s % 86400) / 3600), "HRS"], [Math.floor((s % 3600) / 60), "MIN"], [s % 60, "SEC"]] as const;
  return (
    <div className="flex items-start gap-1" role="timer" aria-label={`${parts.map(([n, l]) => `${n} ${l.toLowerCase()}`).join(" ")} left`}>
      {parts.map(([n, l], i) => (
        <div key={l} className="flex items-start gap-1" aria-hidden>
          {i > 0 && <span className="pt-1.5 font-mono text-xl text-[var(--kt-muted)]">:</span>}
          <div className="flex flex-col items-center">
            <span className="kt-pill min-w-11 rounded-lg px-1.5 py-1 font-mono text-2xl font-bold tabular-nums">{String(n).padStart(2, "0")}</span>
            <span className="mt-1 kt-label text-[9px]!">{l}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
