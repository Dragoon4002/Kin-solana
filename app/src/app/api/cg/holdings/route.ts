import { toAddress } from "@/lib/chain/chain";
import { getHoldings } from "@/lib/server/holdings";

// Public: GET ?owner=<base58> → { items, totalUsd, at }. Mainnet balances priced by CoinGecko (read-only).
export async function GET(req: Request) {
  const owner = toAddress(new URL(req.url).searchParams.get("owner"));
  if (!owner) return Response.json({ error: "owner" }, { status: 400 });
  try {
    return Response.json(await getHoldings(owner), { headers: { "cache-control": "public, s-maxage=60, stale-while-revalidate=300" } });
  } catch (e) {
    console.error("holdings failed", (e as Error).message);
    return Response.json({ error: "unavailable" }, { status: 503 });
  }
}
