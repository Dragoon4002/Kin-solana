// ponytail: in-process rate limits — per serverless instance only (allowShared in graph.ts is the shared one).
const IDLE_PRUNE_MS = 3_600_000;
const hits = new Map<string, number[]>(); // rate-limit key → timestamps

/** Sliding-window limiter: at most `max` hits per `windowMs` for `key`. */
export function allow(key: string, max: number, windowMs = 60_000): boolean {
  const t = Date.now();
  for (const [k, ts] of hits) if (ts[ts.length - 1] < t - IDLE_PRUNE_MS) hits.delete(k); // prune keys idle > 1h
  const list = (hits.get(key) ?? []).filter((x) => x > t - windowMs);
  if (list.length >= max) return false;
  list.push(t);
  hits.set(key, list);
  return true;
}

// Vercel sets x-vercel-forwarded-for / x-real-ip itself; a client-sent x-forwarded-for can be forged (audit).
export const clientIp = (req: Request) =>
  req.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip")?.trim() || "local";
