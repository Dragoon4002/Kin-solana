// Solana Pay URIs so other wallets (Phantom, Solflare…) can pay a Kin account.
// Dependency-free so scripts/check-scan.mts can run it under plain node.
// Devnet USDC (Circle). Keep in sync with chain.ts.
export const USDC_MINT = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";

const ADDR_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/; // base58, case-sensitive: never lowercase
const URI_RE = /^solana:([1-9A-HJ-NP-Za-km-z]{32,44})(?:\?(.*))?$/;

/** "Pay me" URI: USDC transfer, amount in 6-decimal base units (optional). */
export function walletUri(to: string, units?: bigint): string {
  const amt = units && units > 0n ? `&amount=${formatUnits(units)}` : "";
  return `solana:${to}?spl-token=${USDC_MINT}${amt}`;
}

/** 5_000_000n -> "5", 2_500_000n -> "2.5" (Solana Pay amounts are decimal user units). */
function formatUnits(u: bigint): string {
  const whole = u / 1_000_000n;
  const frac = (u % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : `${whole}`;
}

/** "2.5" -> 2_500_000n; null if malformed or finer than 6 decimals. */
function parseAmount(v: string): bigint | null {
  const m = v.match(/^(\d+)(?:\.(\d{1,6}))?$/);
  return m ? BigInt(m[1]) * 1_000_000n + BigInt((m[2] ?? "").padEnd(6, "0")) : null;
}

/**
 * QR text → `{ to, units }` for a USDC payment, "other" for a different token, null if not a pay code.
 * Accepts `solana:<addr>[?amount=…&spl-token=<USDC>]` and a bare address.
 */
function parseWalletUri(text: string): { to: string; units: bigint | null } | "other" | null {
  const t = text.trim();
  if (ADDR_RE.test(t)) return { to: t, units: null };
  const m = t.match(URI_RE);
  if (!m) return null;
  const q = new URLSearchParams(m[2] ?? "");
  const token = q.get("spl-token");
  if (token && token !== USDC_MINT) return "other";
  if (!q.has("amount")) return { to: m[1], units: null };
  const units = parseAmount(q.get("amount") ?? "");
  return units === null ? null : { to: m[1], units: units || null };
}

/** QR text → prefilled Kin pay path, "other" (wrong currency), or null. */
export function walletTarget(text: string): string | "other" | null {
  const w = parseWalletUri(text);
  if (!w || w === "other") return w;
  return `/send?to=${w.to}${w.units ? `&amt=${w.units}` : ""}`;
}
