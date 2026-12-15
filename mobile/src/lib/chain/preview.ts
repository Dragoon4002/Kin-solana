import { USDC_MINT } from "./chain";

// What a write does to the signer's own money, read from simulation (post state includes the network fee).
// Shown before the wallet opens, so the user sees plain amounts instead of instruction bytes.

/** jsonParsed account as getMultipleAccounts / simulateTransaction return it (null = doesn't exist). */
export type ParsedAcc = { lamports: bigint; data: unknown } | null;
export type TokenChange = { mint: string; amount: bigint; decimals: number }; // amount signed: <0 leaves you
export type Preview = { sol: bigint; usdc: bigint; tokens: TokenChange[]; warnings: string[]; show: boolean };

const LOW_SOL = 3_000_000n; // ~ a few more payments' fees + one account rent

type Tok = { owner: string; mint: string; amount: bigint; decimals: number };
function tokenOf(a: ParsedAcc): Tok | null {
  const info = (a?.data as { parsed?: { info?: { owner: string; mint: string; tokenAmount?: { amount: string; decimals: number } } } })?.parsed?.info;
  return info?.tokenAmount
    ? { owner: info.owner, mint: info.mint, amount: BigInt(info.tokenAmount.amount), decimals: info.tokenAmount.decimals }
    : null;
}

/** `pre`/`post` line up with the simulated addresses; index 0 = the payer. */
export function previewOf(payer: string, pre: ParsedAcc[], post: (ParsedAcc | undefined)[]): Preview {
  const after = post[0]?.lamports ?? 0n;
  const sol = after - (pre[0]?.lamports ?? 0n);
  let usdc = 0n;
  let usdcLeft: bigint | null = null;
  const tokens: TokenChange[] = [];
  for (let i = 1; i < pre.length; i++) {
    const a = tokenOf(pre[i]);
    const b = tokenOf(post[i] ?? null);
    const t = b ?? a;
    if (!t || t.owner !== payer) continue; // escrow vaults, other people's accounts
    const amount = (b?.amount ?? 0n) - (a?.amount ?? 0n);
    if (amount === 0n) continue;
    if (t.mint === USDC_MINT) (usdc += amount), (usdcLeft = b?.amount ?? 0n);
    else tokens.push({ mint: t.mint, amount, decimals: t.decimals });
  }
  const warnings: string[] = [];
  if (usdc < 0n && usdcLeft === 0n) warnings.push("This uses all your dollars.");
  if (tokens.some((t) => t.amount < 0n && t.decimals === 0)) warnings.push("You're giving away a collectible. It can't be undone.");
  if (after < LOW_SOL) warnings.push("Leaves very little SOL for future fees.");
  return { sol, usdc, tokens, warnings, show: usdc < 0n || tokens.some((t) => t.amount < 0n) };
}
