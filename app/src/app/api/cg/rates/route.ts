import { getRates } from "@/lib/server/coingecko";

// Public: { rates: { USD: 1, INR, … }, at }. Consumed by the web app and mobile/src/lib/rates.ts.
export async function GET() {
  try {
    return Response.json(await getRates(), { headers: { "cache-control": "public, s-maxage=60, stale-while-revalidate=300" } });
  } catch (e) {
    console.error("rates failed", (e as Error).message);
    return Response.json({ error: "unavailable" }, { status: 503 });
  }
}
