import { HOUR_MS, slowDown, addrOf, allowShared, bad, q, route, UPSERT_ME, UPSERT_THEM, verifiedName } from "@/lib/server/graph";

// Birthdays I keep for my people: (me)-[:BIRTHDAY {month, day, pot?, potAt?}]->(p). Month/day only, no year (privacy).
// Only the person who added a birthday ever reads it. `pot` = the group-gift pot started for it (potAt ms).
// Reminder a week before: /api/birthdays/remind (daily cron).

type Birthday = { address: string; name: string; month: number; day: number; pot: string | null; potAt: number | null };

const MAX_DAY = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function GET(req: Request) {
  return route(req, { birthdays: [] }, async (me) => ({
    birthdays: await q<Birthday>(
      `MATCH (:Person {address: $me})-[b:BIRTHDAY]->(p:Person)
       RETURN p.address AS address, coalesce(p.name, '') AS name, b.month AS month, b.day AS day, b.pot AS pot, b.potAt AS potAt
       LIMIT 200`,
      { me },
    ),
  }));
}

/**
 * {address, month, day, pot?}: save (pot: id = group gift started, null = clear, missing = keep).
 * {address, remove: true}: delete.
 */
export function POST(req: Request) {
  return route(req, { ok: true }, async (me, b) => {
    const them = addrOf(b.address);
    if (!them || them === me) return bad();
    if (!(await allowShared(`birthdays:${me}`, 60, HOUR_MS))) return slowDown();
    if (b.remove === true) {
      await q("MATCH (:Person {address: $me})-[b:BIRTHDAY]->(:Person {address: $them}) DELETE b", { me, them });
      return { ok: true };
    }
    const month = Number(b.month);
    const day = Number(b.day);
    if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(day) || day < 1 || day > MAX_DAY[month - 1]) return bad();
    const setPot = b.pot !== undefined;
    const pot = b.pot === null || b.pot === undefined ? null : addrOf(b.pot);
    if (setPot && b.pot !== null && !pot) return bad();

    const [meName, themName] = await Promise.all([verifiedName(me), verifiedName(them)]);
    if (!themName) return bad("That account isn't on Kin");
    await q(
      `${UPSERT_ME}
       WITH me
       ${UPSERT_THEM}
       MERGE (me)-[b:BIRTHDAY]->(p) ON CREATE SET b.since = timestamp()
       SET b.month = $month, b.day = $day
       FOREACH (_ IN CASE WHEN $setPot THEN [1] ELSE [] END |
         SET b.pot = $pot, b.potAt = CASE WHEN $pot IS NULL THEN null ELSE timestamp() END)`,
      { me, meName, them, themName, month, day, setPot, pot },
    );
    return { ok: true };
  });
}
