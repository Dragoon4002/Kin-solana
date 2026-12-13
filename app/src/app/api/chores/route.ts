import { cleanDue, cleanTitle, STREAK_MILESTONES, streakWeeks, weekStart } from "@/lib/social/choreMeta";
import { getEscrow, txEvents } from "@/lib/chain/programs";
import { isSig } from "@/lib/server/paid";
import { toDollars } from "@/lib/chain/money";
import { HOUR_MS, slowDown, addrOf, allowShared, bad, parseAddrs, q, route, verifiedName } from "@/lib/server/graph";
import { notify } from "@/lib/server/push";
import type { Address } from "@solana/kit";

/**
 * Chore titles/due dates, so every phone sees "Dishes", not "A chore".
 * POST {id, title, due?}: only the person who funded chore `id` (checked onchain) can save it; the first save tells the kid.
 * POST {action: "done", id}: only the kid of chore `id` (checked onchain); marks it done once and tells the parent.
 * POST {action: "paid", id, sig}: the parent, after release `sig`; records paidAt + amount, tells the kid → {streak, milestone}.
 * GET ?ids=a,b,c (escrow addresses): labels (+ doneAt ms, 0 = not yet) for the chores the caller gives or does.
 * GET ?board=1: family board. Family = every parent in my chores (either side) → each of their kids' week + streak.
 */
export function POST(req: Request) {
  return route(req, { ok: true }, async (me, b) => {
    const id = addrOf(b.id);
    if (b.action === "paid") return id ? paid(me, id, b.sig) : bad();
    const done = b.action === "done";
    const title = cleanTitle(b.title);
    if (!id || (!done && !title)) return bad();
    if (!(await allowShared(`chores:${me}`, 60, HOUR_MS))) return slowDown();
    const e = await getEscrow(id).catch(() => null);
    if (!e || e.kind !== "chore" || (done ? e.to : e.from) !== me) return bad("forbidden", 403);
    // ponytail: USD in pushes (the server doesn't know the reader's currency); screens show local money.
    const reward = `$${toDollars(e.amount).toFixed(2)}`;

    if (done) {
      const [row] = await q<{ first: boolean; title: string | null }>(
        `MERGE (c:Chore {id: $id}) ON CREATE SET c.from = $from, c.to = $to, c.at = timestamp()
         WITH c, c.doneAt IS NULL AS first SET c.doneAt = coalesce(c.doneAt, timestamp())
         RETURN first, c.title AS title`,
        { id, from: e.from, to: e.to },
      );
      if (row?.first) {
        const kid = await verifiedName(me);
        await notify(e.from, {
          title: `${kid ? `@${kid}` : "Someone"} did a chore`,
          body: `'${row.title ?? "A chore"}' is done — check it and pay ${reward}`,
          url: `/chores/${id}`,
          tag: `chore-${id}`,
        });
      }
      return { ok: true };
    }

    const [row] = await q<{ fresh: boolean }>(
      `OPTIONAL MATCH (old:Chore {id: $id}) WITH old.title IS NULL AS fresh
       MERGE (c:Chore {id: $id}) SET c.title = $title, c.due = $due, c.from = $from, c.to = $to, c.at = timestamp()
       RETURN fresh`,
      { id, title, due: cleanDue(b.due), from: e.from, to: e.to },
    );
    if (row?.fresh) {
      const parent = await verifiedName(me);
      await notify(e.to, { title: `New chore from ${parent ? `@${parent}` : "your family"}`, body: `'${title}' — earn ${reward}`, url: `/chores/${id}`, tag: `chore-${id}` });
    }
    return { ok: true };
  });
}

/** Settled chores close onchain, so the release payment is the proof: our EscrowSettled(RELEASED) for this chore and kid. */
async function paid(me: Address, id: Address, sig: unknown) {
  if (!isSig(sig)) return bad();
  if (!(await allowShared(`chores:${me}`, 60, HOUR_MS))) return slowDown();
  const ev = (await txEvents(sig).catch(() => [])).find((e) => e.name === "EscrowSettled" && e.data.escrow === id && e.data.kind === 0);
  if (ev?.name !== "EscrowSettled") return bad("not paid", 409);
  const [row] = await q<{ first: boolean; title: string | null; times: number[] }>(
    `MATCH (c:Chore {id: $id}) WHERE c.from = $me AND c.to = $to
     WITH c, c.paidAt IS NULL AS first SET c.paidAt = coalesce(c.paidAt, timestamp()), c.amount = $amount
     WITH c, first OPTIONAL MATCH (o:Chore {to: $to}) WHERE o.paidAt IS NOT NULL AND o.id <> $id
     RETURN first, c.title AS title, collect(o.paidAt) AS times`,
    { id, me, to: ev.data.destOwner, amount: Number(ev.data.amount) },
  );
  if (!row) return bad("forbidden", 403);
  const now = Date.now();
  const streak = streakWeeks([...row.times, now], now);
  const milestone = row.first && streak !== streakWeeks(row.times, now) && STREAK_MILESTONES.includes(streak);
  if (row.first) {
    const parent = await verifiedName(me);
    const who = parent ? `@${parent}` : "Your family";
    await notify(ev.data.destOwner, { title: `${who} paid your chore ✅`, body: `'${row.title ?? "A chore"}' — nice work`, url: "/chores", tag: `chore-${id}` });
    if (milestone) await notify(ev.data.destOwner, { title: `🔥 ${streak}-week chore streak!`, body: "A paid chore every week. Keep it going!", url: "/chores", tag: `streak-${streak}` });
  }
  return { streak, milestone };
}

type BoardRow = { kid: Address; done: number; paid: number; streak: number; earned: number };

export function GET(req: Request) {
  return route(req, {}, async (me) => {
    if (new URL(req.url).searchParams.get("board")) return board(me);
    const ids = parseAddrs(new URL(req.url).searchParams.get("ids"));
    if (!ids) return bad();
    const rows = await q<{ id: string; title: string | null; due: number | null; doneAt: number | null }>(
      `MATCH (c:Chore) WHERE c.id IN $ids AND $me IN [c.from, c.to] RETURN c.id AS id, c.title AS title, c.due AS due, c.doneAt AS doneAt`,
      { ids, me },
    );
    return Object.fromEntries(rows.map((r) => [r.id, { title: r.title, due: r.due, doneAt: r.doneAt ?? 0 }]));
  });
}

async function board(me: Address): Promise<BoardRow[]> {
  // ponytail: whole family history per call; fine for a family's chores, paginate if one grows to thousands.
  const rows = await q<{ kid: Address; doneAt: number[]; paidAt: number[]; amount: number[] }>(
    `MATCH (m:Chore) WHERE $me IN [m.from, m.to] WITH collect(DISTINCT m.from) AS parents
     MATCH (c:Chore) WHERE c.from IN parents
     RETURN c.to AS kid, collect(coalesce(c.doneAt, 0)) AS doneAt, collect(coalesce(c.paidAt, 0)) AS paidAt, collect(coalesce(c.amount, 0)) AS amount`,
    { me },
  );
  const now = Date.now(), week = weekStart(now);
  const thisWeek = (ts: number[]) => ts.filter((t) => t >= week).length;
  return rows.map((r) => ({
    kid: r.kid,
    done: thisWeek(r.doneAt),
    paid: thisWeek(r.paidAt),
    streak: streakWeeks(r.paidAt, now),
    earned: r.amount.reduce((a, x, i) => a + (r.paidAt[i] > 0 ? x : 0), 0),
  }));
}
