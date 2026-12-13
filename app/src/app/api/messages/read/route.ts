import { addrOf, bad, q, route } from "@/lib/server/graph";

/** {with} → mark their messages to me read. Own view only, so the read-session token may call it (TOKEN_POSTS). */
export function POST(req: Request) {
  return route(req, { ok: true }, async (me, b) => {
    const them = addrOf(b.with);
    if (!them) return bad();
    await q(`MATCH (:Person {address: $them})-[:SENT]->(m:Message)-[:TO]->(:Person {address: $me}) WHERE NOT m.read SET m.read = true`, { me, them });
    return { ok: true };
  });
}
