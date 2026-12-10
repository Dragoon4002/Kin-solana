import { slowDown } from "@/lib/server/graph";
import { isAddress } from "@solana/kit";
import { allow, clientIp } from "@/lib/server/rate";
import { SESSION_DAYS, signToken, verifyWalletSig } from "@/lib/server/session";

const DAY_S = 86_400;
const MAX_SKEW_S = 300;
// POST {address, ts, sig} — sig = wallet signMessage (ed25519, base58) over `Kin session <address> <ts>` → {token, exp}.
export async function POST(req: Request) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) return Response.json({ error: "unavailable" }, { status: 503 });
  if (!allow(`session:${clientIp(req)}`, 30)) return slowDown();
  const b = (await req.json().catch(() => null)) as { address?: unknown; ts?: unknown; sig?: unknown } | null;
  const { address, ts, sig } = b ?? {};
  if (typeof address !== "string" || !isAddress(address) || typeof ts !== "string" || !/^\d{10}$/.test(ts) || typeof sig !== "string" || Math.abs(Date.now() / 1000 - Number(ts)) > MAX_SKEW_S)
    return Response.json({ error: "invalid" }, { status: 400 });
  const ok = await verifyWalletSig(address, `Kin session ${address} ${ts}`, sig);
  if (!ok) return Response.json({ error: "unauthorized" }, { status: 401 });
  const exp = Math.floor(Date.now() / 1000) + SESSION_DAYS * DAY_S;
  return Response.json({ token: signToken(address, exp, secret), exp });
}
