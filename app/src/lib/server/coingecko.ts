import "server-only";

// CoinGecko (server only — the key never reaches the browser or the app). Pro/Analyst by default;
// COINGECKO_DEMO=1 switches to the free Demo API.
export const CURRENCIES = ["INR", "PHP", "MXN", "NGN", "AED", "GBP", "EUR"] as const;
export type Rates = { rates: Record<string, number>; at: number };

/** GET a CoinGecko path (e.g. "/simple/price?ids=…"), cached `revalidate` seconds by Next's fetch cache. Throws on failure. */
export async function cg<T>(path: string, revalidate: number): Promise<T> {
  const key = process.env.COINGECKO_API_KEY;
  if (!key) throw new Error("COINGECKO_API_KEY missing");
  const demo = process.env.COINGECKO_DEMO === "1";
  const base = demo ? "https://api.coingecko.com/api/v3" : "https://pro-api.coingecko.com/api/v3";
  const res = await fetch(base + path, { headers: { [demo ? "x-cg-demo-api-key" : "x-cg-pro-api-key"]: key }, next: { revalidate } });
  if (!res.ok) throw new Error(`coingecko ${res.status}`);
  return res.json() as Promise<T>;
}

/** USDC price in each fiat = local currency per dollar. Cached 60s. Throws on failure. */
export async function getRates(): Promise<Rates> {
  const j = await cg<{ "usd-coin"?: Record<string, number> }>(`/simple/price?ids=usd-coin&vs_currencies=${CURRENCIES.join(",").toLowerCase()}`, 60);
  const rates: Record<string, number> = { USD: 1 };
  for (const c of CURRENCIES) {
    const v = j["usd-coin"]?.[c.toLowerCase()];
    if (typeof v === "number" && v > 0) rates[c] = v;
  }
  return { rates, at: Date.now() };
}
