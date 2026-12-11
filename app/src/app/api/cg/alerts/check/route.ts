import { timingSafeEqual } from "node:crypto";
import { graphEnabled, q } from "@/lib/server/graph";
import { getRates } from "@/lib/server/coingecko";
import { sendExpo } from "@/lib/server/push";

// Vercel Cron (app/vercel.json): fetch rates once, push every crossed alert, mark it fired (one-shot).
// Vercel sends `Authorization: Bearer $CRON_SECRET`.

type Due = { id: string; currency: string; token: string };

function cronOk(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return Boolean(secret) && got.length === want.length && timingSafeEqual(got, want);
}

export async function GET(req: Request) {
  if (!cronOk(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!graphEnabled()) return Response.json({ fired: 0 });
  try {
    const { rates } = await getRates();
    const due = await q<Due>(
      `MATCH (a:RateAlert) WHERE a.firedAt IS NULL AND a.currency IN keys($rates)
       WITH a, $rates[a.currency] AS r
       WHERE (a.above IS NOT NULL AND r >= a.above) OR (a.below IS NOT NULL AND r <= a.below)
       SET a.firedAt = timestamp()
       RETURN a.id AS id, a.currency AS currency, a.token AS token`,
      { rates },
    );
    await Promise.all(
      due.map((a) => {
        const rate = new Intl.NumberFormat("en", { style: "currency", currency: a.currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(rates[a.currency]);
        return sendExpo([a.token], { title: "Good time to send home", body: `1 dollar = ${rate} now`, url: "/send" });
      }),
    );
    return Response.json({ fired: due.length });
  } catch (e) {
    console.error("alerts check failed", (e as Error).message?.slice(0, 300));
    return Response.json({ error: "unavailable" }, { status: 503 });
  }
}
