import { randomUUID } from "node:crypto";
import { HOUR_MS, allowShared, bad, q, route, slowDown, UPSERT_ME } from "@/lib/server/graph";
import { CURRENCIES } from "@/lib/server/coingecko";

// Rate alerts: (:Person)-[:ALERT]->(:RateAlert {id, currency, above, below, token, at, firedAt}).
// One-shot: /api/cg/alerts/check pushes once and sets firedAt.

export type Alert = { id: string; currency: string; above: number | null; below: number | null; at: number; firedAt: number | null };
const MAX_ALERTS = 10;
const EXPO = /^Expo(nent)?PushToken\[[\w-]{10,200}\]$/; // same as /api/push/subscribe
const level = (v: unknown) => (v == null ? null : typeof v === "number" && Number.isFinite(v) && v > 0 && v < 1e7 ? v : undefined);

export const GET = (req: Request) =>
  route(req, { alerts: [] }, async (me) => ({
    alerts: await q<Alert>(
      `MATCH (:Person {address: $me})-[:ALERT]->(a:RateAlert)
       RETURN a.id AS id, a.currency AS currency, a.above AS above, a.below AS below, a.at AS at, a.firedAt AS firedAt
       ORDER BY a.at DESC`,
      { me },
    ),
  }));

/** {currency, above?, below?, expoToken} → {id}. */
export const POST = (req: Request) =>
  route(req, { ok: true }, async (me, b) => {
    const above = level(b.above);
    const below = level(b.below);
    const currency = b.currency;
    if (
      !CURRENCIES.includes(currency as (typeof CURRENCIES)[number]) ||
      above === undefined ||
      below === undefined ||
      (above === null && below === null) ||
      typeof b.expoToken !== "string" ||
      !EXPO.test(b.expoToken)
    )
      return bad();
    if (!(await allowShared(`alerts:${me}`, 20, HOUR_MS))) return slowDown();
    const [{ n }] = await q<{ n: number }>("MATCH (:Person {address: $me})-[:ALERT]->(a:RateAlert) RETURN count(a) AS n", { me });
    if (n >= MAX_ALERTS) return bad("too many", 429);
    const id = randomUUID();
    await q(
      `${UPSERT_ME}
       CREATE (me)-[:ALERT]->(:RateAlert {id: $id, currency: $currency, above: $above, below: $below, token: $token, at: timestamp()})`,
      { me, meName: null, id, currency, above, below, token: b.expoToken },
    );
    return { id };
  });

/** DELETE ?id= (mine only). */
export const DELETE = (req: Request) =>
  route(req, { ok: true }, async (me) => {
    const id = new URL(req.url).searchParams.get("id");
    if (!id) return bad();
    await q("MATCH (:Person {address: $me})-[:ALERT]->(a:RateAlert {id: $id}) DETACH DELETE a", { me, id });
    return { ok: true };
  });
