// Price alerts: shared by /api/cg/alerts (CRUD) and /api/cg/alerts/check (cron). No server-only imports so scripts/check-alerts.mts can load it.

/** CoinGecko coin id ("bitcoin", "jupiter-exchange-solana"). */
export const COIN_ID = /^[a-z0-9-]{1,60}$/;

export type Level = { above: number | null; below: number | null };

/** True once `price` (USD) reached the alert's level. One-shot: caller marks it fired. */
export const crossed = (a: Level, price: number | undefined): boolean =>
  typeof price === "number" && price > 0 && ((a.above != null && price >= a.above) || (a.below != null && price <= a.below));

// Price-triggered action: Kin can't move money without the owner's signature, so a fired alert only PRE-FILLS a
// screen (send / gift / swap) from the push; the owner still signs once. Amount = local money as typed + its currency.
export type Action = { kind: "send" | "gift" | "buy"; to?: string; amount: string; currency: string; coin?: string };
const CURRENCIES = new Set(["USD", "INR", "PHP", "MXN", "NGN", "AED", "GBP", "EUR"]); // = /api/cg/rates
const NAME = /^@?([a-z0-9_]{3,20})$/; // = HANDLE_RE
const ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/; // base58 account, case-sensitive
const AMOUNT = /^\d{1,9}(\.\d{1,2})?$/;

/** Body `action` → Action | null (none) | undefined (invalid). send: @name or account; gift: @name; buy: coin. */
export function parseAction(v: unknown): Action | null | undefined {
  if (v == null) return null;
  if (typeof v !== "object") return undefined;
  const { kind, to, amount, currency, coin } = v as Record<string, unknown>;
  const amt = typeof amount === "number" || typeof amount === "string" ? String(amount) : "";
  if (!AMOUNT.test(amt) || !(Number(amt) > 0) || typeof currency !== "string" || !CURRENCIES.has(currency)) return undefined;
  if (kind === "buy") return typeof coin === "string" && COIN_ID.test(coin) && coin !== "usd-coin" ? { kind, amount: amt, currency, coin } : undefined;
  if ((kind !== "send" && kind !== "gift") || typeof to !== "string") return undefined;
  const name = NAME.exec(to)?.[1];
  if (name) return { kind, to: `@${name}`, amount: amt, currency };
  return kind === "send" && ADDR.test(to) ? { kind, to, amount: amt, currency } : undefined;
}

/** Fired alert's action → push call-to-action + the screen it opens. */
export function actionPush(a: Action, coinName: string): { cta: string; url: string } {
  const money = new Intl.NumberFormat("en", { style: "currency", currency: a.currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(a.amount));
  const p = new URLSearchParams({ amount: a.amount, cur: a.currency });
  if (a.kind === "buy") return { cta: `tap to buy ${money} of ${coinName}`, url: `/swap?buy=${a.coin}&${p}` };
  p.set("to", a.to!);
  const who = a.to!.startsWith("@") ? a.to! : `${a.to!.slice(0, 4)}…${a.to!.slice(-4)}`;
  return { cta: a.kind === "gift" ? `tap to gift ${who} ${money}` : `tap to send ${who} ${money}`, url: `/${a.kind}?${p}` };
}
