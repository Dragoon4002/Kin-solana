import { timingSafeEqual } from "node:crypto";
import { graphEnabled, q } from "@/lib/server/graph";
import { cg } from "@/lib/server/coingecko";
import { crossed } from "@/lib/server/alerts";
import { sendExpo } from "@/lib/server/push";

// Cron (Vercel: app/vercel.json; elsewhere any scheduler calling GET with the header below):
// one CoinGecko call for every watched coin, push each crossed alert once, mark it fired (one-shot).
// Needs `Authorization: Bearer $CRON_SECRET`.

type Pending = { id: string; coin: string; above: number | null; below: number | null };
type Market = { id: string; name: string; current_price: number | null };

function cronOk(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return Boolean(secret) && got.length === want.length && timingSafeEqual(got, want);
}

const usd = (n: number) => (n >= 1 ? `$${n.toLocaleString("en", { maximumFractionDigits: 2 })}` : `$${n.toPrecision(4)}`);

export async function GET(req: Request) {
  if (!cronOk(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!graphEnabled()) return Response.json({ fired: 0 });
  try {
    await q("MATCH (a:RateAlert) WHERE a.coin IS NULL DETACH DELETE a"); // legacy fiat-rate alerts
    const pending = await q<Pending>(
      "MATCH (a:RateAlert) WHERE a.firedAt IS NULL RETURN a.id AS id, a.coin AS coin, a.above AS above, a.below AS below",
    );
    if (!pending.length) return Response.json({ fired: 0 });
    // ponytail: one call, ≤250 ids (coins/markets page size); paginate if distinct watched coins ever exceed that.
    const ids = [...new Set(pending.map((a) => a.coin))].slice(0, 250);
    const markets = await cg<Market[]>(`/coins/markets?vs_currency=usd&per_page=250&ids=${ids.join(",")}`, 60);
    const byId = new Map(markets.map((m) => [m.id, m]));
    const hit = pending.filter((a) => crossed(a, byId.get(a.coin)?.current_price ?? undefined)).map((a) => a.id);
    if (!hit.length) return Response.json({ fired: 0 });
    // firedAt IS NULL re-checked so overlapping runs never push twice.
    const due = await q<{ coin: string; above: number | null; below: number | null; token: string }>(
      `MATCH (a:RateAlert) WHERE a.id IN $hit AND a.firedAt IS NULL
       SET a.firedAt = timestamp()
       RETURN a.coin AS coin, a.above AS above, a.below AS below, a.token AS token`,
      { hit },
    );
    await Promise.all(
      due.map((a) => {
        const m = byId.get(a.coin)!;
        const title = a.above != null ? `${m.name} is above ${usd(a.above)}` : `${m.name} is below ${usd(a.below!)}`;
        return sendExpo([a.token], { title, body: `${m.name} is ${usd(m.current_price!)} now`, url: "/rates" });
      }),
    );
    return Response.json({ fired: due.length });
  } catch (e) {
    console.error("alerts check failed", (e as Error).message?.slice(0, 300));
    return Response.json({ error: "unavailable" }, { status: 503 });
  }
}
