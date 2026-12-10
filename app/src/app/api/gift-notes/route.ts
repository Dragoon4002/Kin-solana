import { isAddress } from "@solana/kit";
import { cleanText } from "@/lib/social/invoiceMeta";
import { getEscrow } from "@/lib/chain/programs";
import { HOUR_MS, slowDown, addrOf, allowShared, bad, q, route } from "@/lib/server/graph";

// (:GiftNote {id, from, to, body, at}) — the message on a Kin-name gift. The held-money record has no message
// field, so the note lives here keyed by its id (address); the money (amount, date, who) is always read onchain.
// Gift links keep their message in the link itself (lib/giftLinks.ts), never here.

const MAX_NOTE = 120;

/** ?id=<escrow id> → {body} for the gift's sender or recipient, else {body: null}. */
export function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  return route(req, { body: null }, async (me) => {
    if (!id || !isAddress(id)) return bad();
    const [r] = await q<{ body: string }>(`MATCH (n:GiftNote {id: $id}) WHERE $me IN [n.from, n.to] RETURN n.body AS body`, { id, me });
    return { body: r?.body ?? null };
  });
}

/** {id, body} → sender only, checked onchain; first write wins (the note can't be swapped after it's sent). */
export function POST(req: Request) {
  return route(req, { ok: true }, async (me, b) => {
    if (!(await allowShared(`giftnotes:${me}`, 30, HOUR_MS))) return slowDown();
    const id = addrOf(b.id);
    const body = cleanText(b.body, MAX_NOTE);
    if (!id || !body) return bad();
    const e = await getEscrow(id).catch(() => null);
    if (!e || e.from !== me) return bad("forbidden", 403);
    await q(`MERGE (n:GiftNote {id: $id}) ON CREATE SET n.from = $me, n.to = $to, n.body = $body, n.at = timestamp()`, {
      id, me, to: e.to, body,
    });
    return { ok: true };
  });
}
