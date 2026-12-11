import { cleanDue, cleanTitle } from "@/lib/social/choreMeta";
import { getEscrow } from "@/lib/chain/programs";
import { toDollars } from "@/lib/chain/money";
import { HOUR_MS, slowDown, addrOf, allowShared, bad, parseAddrs, q, route, verifiedName } from "@/lib/server/graph";
import { notify } from "@/lib/server/push";

/**
 * Chore titles/due dates, so every phone sees "Dishes", not "A chore".
 * POST {id, title, due?}: only the person who funded chore `id` (checked onchain) can save it; the first save tells the kid.
 * POST {action: "done", id}: only the kid of chore `id` (checked onchain); marks it done once and tells the parent.
 * GET ?ids=a,b,c (escrow addresses): labels (+ doneAt ms, 0 = not yet) for the chores the caller gives or does.
 */
export function POST(req: Request) {
  return route(req, { ok: true }, async (me, b) => {
    const id = addrOf(b.id);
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

export function GET(req: Request) {
  return route(req, {}, async (me) => {
    const ids = parseAddrs(new URL(req.url).searchParams.get("ids"));
    if (!ids) return bad();
    const rows = await q<{ id: string; title: string | null; due: number | null; doneAt: number | null }>(
      `MATCH (c:Chore) WHERE c.id IN $ids AND $me IN [c.from, c.to] RETURN c.id AS id, c.title AS title, c.due AS due, c.doneAt AS doneAt`,
      { ids, me },
    );
    return Object.fromEntries(rows.map((r) => [r.id, { title: r.title, due: r.due, doneAt: r.doneAt ?? 0 }]));
  });
}
