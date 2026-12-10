import { cleanDue, cleanTitle } from "@/lib/social/choreMeta";
import { getEscrow } from "@/lib/chain/programs";
import { HOUR_MS, slowDown, addrOf, allowShared, bad, parseAddrs, q, route } from "@/lib/server/graph";

/**
 * Chore titles/due dates, so every phone sees "Dishes", not "A chore".
 * POST {id, title, due?}: only the person who funded chore `id` (checked onchain) can save it.
 * GET ?ids=a,b,c (escrow addresses): labels for the chores the caller gives or does.
 */
export function POST(req: Request) {
  return route(req, { ok: true }, async (me, b) => {
    const id = addrOf(b.id);
    const title = cleanTitle(b.title);
    if (!id || !title) return bad();
    if (!(await allowShared(`chores:${me}`, 60, HOUR_MS))) return slowDown();
    const e = await getEscrow(id).catch(() => null);
    if (!e || e.from !== me || e.kind !== "chore") return bad("forbidden", 403);
    await q(`MERGE (c:Chore {id: $id}) SET c.title = $title, c.due = $due, c.from = $from, c.to = $to, c.at = timestamp()`, {
      id, title, due: cleanDue(b.due), from: e.from, to: e.to,
    });
    return { ok: true };
  });
}

export function GET(req: Request) {
  return route(req, {}, async (me) => {
    const ids = parseAddrs(new URL(req.url).searchParams.get("ids"));
    if (!ids) return bad();
    const rows = await q<{ id: string; title: string; due: number }>(
      `MATCH (c:Chore) WHERE c.id IN $ids AND $me IN [c.from, c.to] RETURN c.id AS id, c.title AS title, c.due AS due`,
      { ids, me },
    );
    return Object.fromEntries(rows.map((r) => [r.id, { title: r.title, due: r.due }]));
  });
}
