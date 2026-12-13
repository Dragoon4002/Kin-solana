// Price alerts: shared by /api/cg/alerts (CRUD) and /api/cg/alerts/check (cron). No server-only imports so scripts/check-alerts.mts can load it.

/** CoinGecko coin id ("bitcoin", "jupiter-exchange-solana"). */
export const COIN_ID = /^[a-z0-9-]{1,60}$/;

export type Level = { above: number | null; below: number | null };

/** True once `price` (USD) reached the alert's level. One-shot: caller marks it fired. */
export const crossed = (a: Level, price: number | undefined): boolean =>
  typeof price === "number" && price > 0 && ((a.above != null && price >= a.above) || (a.below != null && price <= a.below));
