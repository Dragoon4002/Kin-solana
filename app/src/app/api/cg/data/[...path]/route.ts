import { cg } from "@/lib/server/coingecko";

// Read-only CoinGecko proxy for the mobile Practice, Trade, Spot, Swap and Perps pages: GET /api/cg/data/<coingecko path>?<query>.
// Only the paths below pass (each with its cache seconds), so the key can't be spent on anything else.
const B58 = "[1-9A-HJ-NP-Za-km-z]{32,44}";
const SOL = `onchain/networks/solana`;
const ALLOW: [RegExp, number][] = [
  [/^coins\/markets$/, 20], // voice/price answers: keep close to coingecko.com
  [/^coins\/[a-z0-9-]{1,60}\/market_chart$/, 300],
  [new RegExp(`^${SOL}/(trending_pools|new_pools)$`), 60],
  [/^onchain\/search\/pools$/, 60],
  [new RegExp(`^${SOL}/pools/${B58}$`), 30],
  [new RegExp(`^${SOL}/pools/${B58}/ohlcv/(minute|hour|day)$`), 60],
  [new RegExp(`^${SOL}/pools/${B58}/trades$`), 15],
  [new RegExp(`^${SOL}/tokens/${B58}/info$`), 3600],
  [new RegExp(`^onchain/wallets/${B58}/(balances|pnl)$`), 30],
  [new RegExp(`^${SOL}/tokens/${B58}/pools$`), 300],
  [/^derivatives$/, 60],
];

type Ctx = { params: Promise<{ path: string[] }> };

export async function GET(req: Request, { params }: Ctx) {
  const path = (await params).path.join("/");
  const ttl = ALLOW.find(([re]) => re.test(path))?.[1];
  if (ttl === undefined) return Response.json({ error: "not allowed" }, { status: 404 });
  try {
    const data = await cg<unknown>(`/${path}${new URL(req.url).search}`, ttl);
    return Response.json(data, { headers: { "cache-control": `public, s-maxage=${ttl}, stale-while-revalidate=${ttl * 5}` } });
  } catch (e) {
    console.error("cg data failed", path, (e as Error).message);
    return Response.json({ error: "unavailable" }, { status: 503 });
  }
}
