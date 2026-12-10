import { getEscrow } from "@/lib/chain/programs";
import { HOUR_MS, slowDown, addrOf, allowShared, bad, parseAddrs, q, route } from "@/lib/server/graph";

/**
 * What a bill is for ("school" | "rent" | "doctor" | "other") — not onchain.
 * POST {id, for}: only the person who set bill `id` aside (checked onchain) can save it.
 * GET ?ids=a,b,c (escrow addresses): labels for the bills the caller sent, collects or checks.
 */
const FOR = ["school", "rent", "doctor", "other"];

export function POST(req: Request) {
  return route(req, { ok: true }, async (me, b) => {
    const id = addrOf(b.id);
    if (!id || typeof b.for !== "string" || !FOR.includes(b.for)) return bad();
    if (!(await allowShared(`bills:${me}`, 60, HOUR_MS))) return slowDown();
    const e = await getEscrow(id).catch(() => null);
    // Bill terms (lib/programs kindOf): someone other than the sender (or no one) OKs it.
    if (!e || e.from !== me || e.kind !== "bill") return bad("forbidden", 403);
    await q(`MERGE (x:Bill {id: $id}) SET x.for = $for, x.from = $from, x.to = $to, x.approver = $approver, x.at = timestamp()`, {
      id, for: b.for, from: e.from, to: e.to, approver: e.approver,
    });
    return { ok: true };
  });
}

export function GET(req: Request) {
  return route(req, {}, async (me) => {
    const ids = parseAddrs(new URL(req.url).searchParams.get("ids"));
    if (!ids) return bad();
    const rows = await q<{ id: string; for: string }>(
      `MATCH (x:Bill) WHERE x.id IN $ids AND $me IN [x.from, x.to, x.approver] RETURN x.id AS id, x.for AS for`,
      { ids, me },
    );
    return Object.fromEntries(rows.map((r) => [r.id, r.for]));
  });
}
