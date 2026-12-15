import { randomUUID } from "node:crypto";
import { HOUR_MS, allowShared, bad, q, route, slowDown, UPSERT_ME } from "@/lib/server/graph";
import { COIN_ID, parseAction, type Action } from "@/lib/server/alerts";

// Token price alerts: (:Person)-[:ALERT]->(:RateAlert {id, coin, above, below, token, at, firedAt, action}); levels in USD.
// action = optional pre-filled send/gift/buy opened from the push (JSON string; Neo4j has no map properties).
// One-shot: /api/cg/alerts/check pushes once and sets firedAt.
// Legacy fiat-rate rows (currency, no coin) are hidden here and removed by the checker.

export type Alert = { id: string; coin: string; above: number | null; below: number | null; at: number; firedAt: number | null; action: Action | null };
const MAX_ALERTS = 10;
const EXPO = /^Expo(nent)?PushToken\[[\w-]{10,200}\]$/; // same as /api/push/subscribe
const level = (v: unknown) => (v == null ? null : typeof v === "number" && Number.isFinite(v) && v > 0 && v < 1e9 ? v : undefined);

export const GET = (req: Request) =>
  route(req, { alerts: [] }, async (me) => ({
    alerts: (
      await q<Omit<Alert, "action"> & { action: string | null }>(
        `MATCH (:Person {address: $me})-[:ALERT]->(a:RateAlert) WHERE a.coin IS NOT NULL
         RETURN a.id AS id, a.coin AS coin, a.above AS above, a.below AS below, a.at AS at, a.firedAt AS firedAt, a.action AS action
         ORDER BY a.at DESC`,
        { me },
      )
    ).map((a) => ({ ...a, action: a.action ? (JSON.parse(a.action) as Action) : null })),
  }));

/** {coin, above?, below?, expoToken?, action?} → {id}. No token (build without push): the alert still lands in Kin's Notifications. */
export const POST = (req: Request) =>
  route(req, { ok: true }, async (me, b) => {
    const above = level(b.above);
    const below = level(b.below);
    const coin = b.coin;
    const action = parseAction(b.action);
    if (
      action === undefined ||
      typeof coin !== "string" ||
      !COIN_ID.test(coin) ||
      above === undefined ||
      below === undefined ||
      (above === null && below === null) ||
      (b.expoToken != null && (typeof b.expoToken !== "string" || !EXPO.test(b.expoToken)))
    )
      return bad();
    if (!(await allowShared(`alerts:${me}`, 20, HOUR_MS))) return slowDown();
    const [{ n }] = await q<{ n: number }>(
      "MATCH (:Person {address: $me})-[:ALERT]->(a:RateAlert) WHERE a.coin IS NOT NULL RETURN count(a) AS n",
      { me },
    );
    if (n >= MAX_ALERTS) return bad("too many", 429);
    const id = randomUUID();
    await q(
      `${UPSERT_ME}
       CREATE (me)-[:ALERT]->(:RateAlert {id: $id, coin: $coin, above: $above, below: $below, token: $token, action: $action, at: timestamp()})`,
      { me, meName: null, id, coin, above, below, token: b.expoToken ?? null, action: action && JSON.stringify(action) },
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
