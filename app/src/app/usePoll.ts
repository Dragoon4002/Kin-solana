import { useEffect, useEffectEvent } from "react";

/** Re-run `fn` every `ms` while the tab is visible (hidden tabs don't poll: RPC budget). */
export function usePoll(fn: () => unknown, ms: number, enabled = true) {
  const tick = useEffectEvent(fn);
  useEffect(() => {
    if (!enabled) return;
    const i = setInterval(() => document.visibilityState === "visible" && tick(), ms);
    return () => clearInterval(i);
  }, [ms, enabled]);
}
