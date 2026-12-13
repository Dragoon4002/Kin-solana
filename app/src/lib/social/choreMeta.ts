// Chore labels (title, due) aren't onchain. Shared by /api/chores and the chores screens. No imports: node-checkable.
// Checks: scripts/check-chore-meta.mts.

/** Title safe to store and show: no control/format chars (keeps emoji joiners), trimmed, ≤40 chars. Empty → null. */
export function cleanTitle(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = Array.from(v.replace(/(?!‍)[\p{Cc}\p{Cf}]/gu, "").trim()).slice(0, 40).join("").trim();
  return t || null;
}

/** Due date in unix seconds, or 0 for none/invalid. */
export const cleanDue = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) && v > 0 && v < 2 ** 32 ? v : 0);

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;

/** Start (ms) of the UTC week (Monday 00:00 UTC) holding `ms`. Epoch day 0 was a Thursday. */
export const weekStart = (ms: number): number => {
  const d = Math.floor(ms / DAY_MS);
  return (d - ((d + 3) % 7)) * DAY_MS;
};

/** Weeks in a row (UTC, Mon–Sun) with ≥1 paid chore, up to this week. An empty this-week doesn't break it yet. */
export function streakWeeks(paidAt: number[], now: number): number {
  const weeks = new Set(paidAt.filter((t) => t > 0).map(weekStart));
  let w = weekStart(now);
  if (!weeks.has(w)) w -= WEEK_MS;
  let n = 0;
  for (; weeks.has(w); w -= WEEK_MS) n++;
  return n;
}

/** Streaks worth a "streak bonus?" nudge. */
export const STREAK_MILESTONES = [3, 5, 10];
