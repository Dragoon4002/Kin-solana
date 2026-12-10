// Fake data for /demo screens. Amounts in dollar base units (6 decimals). Nothing here exists onchain.
import { getBase58Decoder, type Address } from "@solana/kit";
import type { GiftLink } from "@/lib/links/giftLinks";
import type { LinkInfo } from "@/lib/links/claimLink";
import { explorerTx, ZERO } from "@/lib/chain/chain";
import { CATEGORIES } from "@/lib/ui/categories";
import type { Receipt } from "@/components/receipt/ReceiptTicket";

const b58 = (n: number, len: number) => getBase58Decoder().decode(new Uint8Array(len).fill(n));
/** Fake payment signature (64 bytes, base58). */
export const fakeHash = (n: number) => b58(n, 64);
const fakeAddr = (n: number) => b58(n, 32) as Address;

export const ME = fakeAddr(0xa1);
const MAYA = fakeAddr(0xb2);
const NOW = Date.now();
const nowSec = Math.floor(NOW / 1000);
const DAY_S = 86_400;

const base = { explorer: explorerTx(fakeHash(0x01)), fromA: ME, toA: MAYA, at: new Date(NOW - 3 * 60_000), block: 70_475_686n, ok: true };
export const RECEIPT_SENT: Receipt = { ...base, amount: 25_000_000n, from: "@sam", to: "@maya", out: true };
export const CAT_FOOD = CATEGORIES[0];

// Gift link: $40 from @maya, opens in 3 days (locked) or already open (unlockAt in the past).
const gift = (g: Partial<GiftLink & { sender: string }>): GiftLink & { sender: string } => ({
  id: fakeAddr(0x07), from: MAYA, recipient: ZERO, amount: 40_000_000n, unlockAt: nowSec + 3 * DAY_S, expiresAt: nowSec + 30 * DAY_S, settled: false, sender: "maya", ...g,
});
export const GIFT = {
  unbound: gift({}),
  minelocked: gift({ recipient: ME }),
  mineReady: gift({ recipient: ME, unlockAt: nowSec - 60 }),
  mineOpened: gift({ recipient: ME, unlockAt: nowSec - 60, settled: true }),
  otherBound: gift({ recipient: fakeAddr(0xc3) }),
  gone: gift({ settled: true, recipient: fakeAddr(0xc3) }),
  fromMe: gift({ from: ME, sender: "sam" }),
};
export const GIFT_MESSAGE = "Happy birthday! Get yourself something nice";

export const CLAIM_INFO: LinkInfo & { sender: string } = { from: MAYA, amount: 30_000_000n, expiresAt: nowSec + 7 * DAY_S, settled: false, sender: "maya" };
