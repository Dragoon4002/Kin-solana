import { createHmac, timingSafeEqual } from "node:crypto";
import { getBase58Encoder, getPublicKeyFromAddress, getUtf8Encoder, isAddress, verifySignature, type Address, type SignatureBytes } from "@solana/kit";

// Read-session token: `<address>.<exp>.<hmac>` (HMAC-SHA256, SESSION_SECRET). Lets the app read
// People/requests without a wallet prompt. Not a key — it can't move money (writes still need a signature).

export const SESSION_DAYS = 180; // renewed silently on each connect → effectively one prompt per device
const mac = (body: string, secret: string) => createHmac("sha256", secret).update(body).digest("base64url");

export function signToken(address: Address, exp: number, secret: string): string {
  const body = `${address}.${exp}`;
  return `${body}.${mac(body, secret)}`;
}

/** Address if `token` is well-formed, untampered and unexpired; else null. */
export function verifyToken(token: string, secret: string, now = Date.now() / 1000): Address | null {
  if (!secret) return null;
  const [a, expRaw, sig, extra] = token.split(".");
  if (extra !== undefined || !a || !sig || !isAddress(a) || !/^\d{10}$/.test(expRaw ?? "")) return null;
  if (Number(expRaw) <= now) return null;
  const want = Buffer.from(mac(`${a}.${expRaw}`, secret));
  const got = Buffer.from(sig);
  return got.length === want.length && timingSafeEqual(got, want) ? a : null;
}

/** True if base58 `sig` is `address`'s ed25519 signature over UTF-8 `text` (wallet signMessage). Never throws. */
export async function verifyWalletSig(address: string, text: string, sig: string): Promise<boolean> {
  try {
    if (!isAddress(address) || !/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(sig)) return false;
    const bytes = getBase58Encoder().encode(sig);
    if (bytes.length !== 64) return false;
    return await verifySignature(await getPublicKeyFromAddress(address), bytes as SignatureBytes, getUtf8Encoder().encode(text));
  } catch {
    return false;
  }
}
