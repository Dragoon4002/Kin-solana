import { fetchMaybeToken } from "@solana-program/token";
import { parseCard, words } from "../../card/params";
import { rpc, toAddress, usdcAccount } from "@/lib/chain/chain";
import { HANDLE_RE, resolveName } from "@/lib/chain/names";
import { allow, clientIp } from "@/lib/server/rate";
import { CORS, payTx, potTx, usdUnits } from "@/lib/server/blink";
import { fetchMaybePot } from "@/lib/solana/generated";

// Blink for a share link (/c, see actions.json): `pot=<id>` → chip in; `pay=<@name>` → send them dollars.
// GET = what the button shows; POST {account} = unsigned devnet tx the person's own wallet signs and pays for.

type Target = { pot: ReturnType<typeof toAddress>; pay: string | null };
function target(q: URLSearchParams): Target {
  const pay = q.get("pay")?.replace(/^@/, "").toLowerCase() ?? "";
  return { pot: toAddress(q.get("pot")), pay: HANDLE_RE.test(pay) ? pay : null };
}
const err = (message: string, status = 400) => Response.json({ message }, { status, headers: CORS });

export const OPTIONS = () => new Response(null, { headers: CORS });

export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = url.searchParams;
  const c = parseCard(q);
  if (!c) return err("This link is broken.");
  const { pot, pay } = target(q);
  const { head, sub } = words(c);
  const base = `/api/actions/c?${q}`;
  const label = pot ? "Chip in" : `Send @${pay}`;
  return Response.json(
    {
      type: "action",
      icon: `${url.origin}/api/card?${q}`,
      title: head || "Paid with Kin",
      description: `${sub ? `${sub} · ` : ""}${pot ? "Chip in to this family pot" : pay ? `Send @${pay} dollars` : "Money for the people you love"} on Kin (Solana devnet).`,
      label: pot || pay ? label : "Open Kin",
      ...(pot || pay
        ? {
            links: {
              actions: [
                ...[1, 5, 10].map((n) => ({ type: "transaction", label: `$${n}`, href: `${base}&usd=${n}` })),
                // {usd} stays literal: the Blink client fills it in.
                { type: "transaction", label, href: `${base}&usd={usd}`, parameters: [{ name: "usd", label: "Dollars", type: "number", required: true, min: 0.01 }] },
              ],
            },
          }
        : { disabled: true }),
    },
    { headers: CORS },
  );
}

export async function POST(req: Request) {
  if (!allow(`blink:${clientIp(req)}`, 20)) return err("Slow down a little and try again.", 429);
  const q = new URL(req.url).searchParams;
  const { pot, pay } = target(q);
  const units = usdUnits(q.get("usd"));
  if (!units) return err("Pick an amount between $0.01 and $100,000.");
  const account = toAddress(((await req.json().catch(() => null)) as { account?: unknown } | null)?.account);
  if (!account) return err("Connect a wallet first.");
  try {
    const hash = (await rpc.getLatestBlockhash().send()).value;
    if (pot) {
      const [p, vault] = await Promise.all([fetchMaybePot(rpc, pot), fetchMaybeToken(rpc, await usdcAccount(pot))]);
      if (!p.exists) return err("This pot is closed.");
      const transaction = await potTx(account, pot, p.data, vault.exists ? vault.data.amount : 0n, units, hash);
      return Response.json({ type: "transaction", transaction, message: "Thanks for chipping in!" }, { headers: CORS });
    }
    if (!pay) return err("Nothing to pay here.");
    const to = await resolveName(pay);
    if (!to) return err(`@${pay} isn't on Kin.`);
    const transaction = await payTx(account, to, units, hash);
    return Response.json({ type: "transaction", transaction, message: `Sent to @${pay}.` }, { headers: CORS });
  } catch (e) {
    console.error("blink failed", (e as Error).message?.slice(0, 300));
    return err("Couldn't reach the network. Try again.", 503);
  }
}
