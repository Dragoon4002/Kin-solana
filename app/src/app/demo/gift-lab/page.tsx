"use client";
// Send-gift animation lab: the real GiftWrap with fake money, plus Replay, slow-mo, send delay, fail and phase pin.
// Dev only (demo layout 404s in production). Touches nothing in the real app.
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { GiftWrap, type WrapPhase } from "@/components/gift/GiftWrap";
import type { GiftMode } from "@/components/gift/GiftNote";

const PHASES: WrapPhase[] = ["note", "fold", "box", "closed", "lift", "fly", "done"];
const SPEEDS = [0.1, 0.25, 0.5, 1];
const DELAYS = [300, 900, 2000, 4000];
const GIFT_URL = "https://getkin.space/gift/open#7.k3y&m=Happy%20birthday";
const unlock = (() => { const d = new Date(); d.setDate(d.getDate() + 3); d.setHours(9, 0, 0, 0); return Math.floor(d.getTime() / 1000); })();
const never = () => () => {};
const btn = "h-9 shrink-0 rounded-full bg-surface-2 px-3 text-xs font-semibold active:scale-95";
const on = "bg-ink! text-bg";

export default function GiftLab() {
  const [run, setRun] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [delay, setDelay] = useState(900);
  const [fail, setFail] = useState(false);
  const [mode, setMode] = useState<GiftMode>("name");
  const [pin, setPin] = useState<WrapPhase | null>(null);
  const mounted = useSyncExternalStore(never, () => true, () => false);

  // ponytail: slow-mo = scale JS timers (GiftWrap's phase holds) + every running CSS animation/transition.
  // Good enough to eyeball; not frame-exact. Restores on unmount.
  useEffect(() => {
    if (speed === 1) return;
    const st = window.setTimeout;
    window.setTimeout = ((fn: TimerHandler, ms?: number, ...a: unknown[]) => st(fn, (ms ?? 0) / speed, ...a)) as typeof setTimeout;
    let raf = 0;
    const tick = () => {
      document.getAnimations().forEach((a) => a.playbackRate !== speed && a.updatePlaybackRate(speed));
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => { window.setTimeout = st; cancelAnimationFrame(raf); };
  }, [speed]);

  const key = `${run}:${mode}:${pin}:${fail}:${delay}`;
  const row = "flex items-center gap-1.5";
  return (
    <>
      <nav aria-label="Gift lab controls" className="sticky top-0 z-[60] flex flex-col gap-1.5 border-b border-line bg-bg/90 px-2 py-1.5 backdrop-blur">
        <div className={`${row} overflow-x-auto [scrollbar-width:none]`}>
          <Link href="/demo" className={`grid place-items-center ${btn}`}>‹ Demo</Link>
          <button className={btn} onClick={() => setRun((r) => r + 1)}>Replay</button>
          <button className={`${btn} ${mode === "name" ? on : ""}`} onClick={() => setMode("name")}>To a name</button>
          <button className={`${btn} ${mode === "link" ? on : ""}`} onClick={() => setMode("link")}>As a link</button>
          <button className={`${btn} ${fail ? on : ""}`} onClick={() => setFail((f) => !f)}>Send fails</button>
        </div>
        <div className={`${row} overflow-x-auto [scrollbar-width:none]`}>
          <span className="shrink-0 text-xs text-muted">Speed</span>
          {SPEEDS.map((s) => <button key={s} className={`${btn} ${speed === s ? on : ""}`} onClick={() => setSpeed(s)}>{s}x</button>)}
          <span className="shrink-0 pl-2 text-xs text-muted">Send takes</span>
          {DELAYS.map((d) => <button key={d} className={`${btn} ${delay === d ? on : ""}`} onClick={() => setDelay(d)}>{d / 1000}s</button>)}
        </div>
        <div className={`${row} overflow-x-auto [scrollbar-width:none]`}>
          <span className="shrink-0 text-xs text-muted">Phase</span>
          <button className={`${btn} ${pin === null ? on : ""}`} onClick={() => setPin(null)}>Live</button>
          {PHASES.map((p) => <button key={p} className={`${btn} ${pin === p ? on : ""}`} onClick={() => setPin(p)}>{p}</button>)}
        </div>
      </nav>
      <div key={key} className="flex flex-1 flex-col">
        {mounted && (
          <GiftWrap from="sam" initial={{ mode, to: "maya", amount: "40", msg: "Happy birthday!" }} opensOn={unlock}
            onClose={() => setRun((r) => r + 1)} suggest={() => []} at={pin ?? undefined} link={GIFT_URL}
            send={async (d) => {
              await new Promise((r) => setTimeout(r, delay));
              if (fail) throw new Error("insufficient balance");
              return d.mode === "link" ? GIFT_URL : undefined;
            }} />
        )}
      </div>
    </>
  );
}
