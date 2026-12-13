import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { HANDLE_RE } from "@/lib/chain/names";
import { toAddress } from "@/lib/chain/chain";
import { parseCard, words } from "../api/card/params";

// Share link for any win: `/c?<card query>[&pay=<@name>|&pot=<id>]`. Link previews (X, WhatsApp, Telegram…) show the
// card picture; on X with a wallet extension it's also a Blink (actions.json → /api/actions/c). Public: only what the
// person chose to share.

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const query = async (p: Props) =>
  new URLSearchParams(Object.entries(await p.searchParams).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));

async function origin() {
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
}

export async function generateMetadata(p: Props): Promise<Metadata> {
  const q = await query(p);
  const c = parseCard(q);
  if (!c) return { title: "Kin" };
  const { head, sub } = words(c);
  const title = head || "Paid with Kin";
  const description = sub ?? "Money for the people you love, anywhere.";
  const images = [{ url: `${await origin()}/api/card?${q}`, width: 1080, height: 1350 }];
  return { title, description, openGraph: { title, description, images }, twitter: { card: "summary_large_image", title, description, images } };
}

export default async function SharePage(p: Props) {
  const q = await query(p);
  const c = parseCard(q);
  const pot = toAddress(q.get("pot"));
  const pay = q.get("pay")?.toLowerCase();
  const btn = "h-14 w-full rounded-full flex items-center justify-center font-semibold";
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6">
      {/* eslint-disable-next-line @next/next/no-img-element -- generated PNG, already sized */}
      {c && <img src={`/api/card?${q}`} alt={words(c).head || "Kin card"} className="w-full rounded-3xl" />}
      {pot ? (
        <Link href={`/pot/join#${pot}`} className={`${btn} bg-brand text-brand-ink`}>Chip in</Link>
      ) : pay && HANDLE_RE.test(pay) ? (
        <Link href={`/send?to=${pay}`} className={`${btn} bg-brand text-brand-ink`}>Send @{pay} money</Link>
      ) : null}
      <Link href="/" className={`${btn} border border-line text-ink`}>Open Kin</Link>
    </main>
  );
}
