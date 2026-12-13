import { timingSafeEqual } from "node:crypto";
import { graphEnabled, q } from "@/lib/server/graph";
import { notify } from "@/lib/server/push";

// Vercel Cron (app/vercel.json), daily: tell whoever added a birthday a week ahead. Once per birthday per year
// (b.remindedYear). Dates in UTC: ponytail, off by up to a day for far-east/west adders; per-user tz if it matters.
// Vercel sends `Authorization: Bearer $CRON_SECRET`.

function cronOk(req: Request): boolean {
  // Same check as /api/cg/alerts/check (route files can't export helpers).
  const secret = process.env.CRON_SECRET;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return Boolean(secret) && got.length === want.length && timingSafeEqual(got, want);
}

export async function GET(req: Request) {
  if (!cronOk(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!graphEnabled()) return Response.json({ sent: 0 });
  const t = new Date(Date.now() + 7 * 86_400_000);
  const y = t.getUTCFullYear();
  const month = t.getUTCMonth() + 1;
  const day = t.getUTCDate();
  // Feb 29 birthdays are kept on Feb 28 in other years (same rule as the app's list).
  const feb29 = month === 2 && day === 28 && new Date(Date.UTC(y, 1, 29)).getUTCMonth() !== 1;
  try {
    const due = await q<{ adder: string; name: string }>(
      `MATCH (a:Person)-[b:BIRTHDAY]->(p:Person)
       WHERE b.month = $month AND (b.day = $day OR ($feb29 AND b.day = 29)) AND coalesce(b.remindedYear, 0) <> $y
       SET b.remindedYear = $y
       RETURN a.address AS adder, coalesce(p.name, '') AS name`,
      { month, day, feb29, y },
    );
    await Promise.all(
      due.map((d) =>
        notify(d.adder, { title: "Birthday next week", body: `@${d.name}'s birthday is next week — start a group gift?`, url: "/birthdays", tag: `bday-${d.name}` }),
      ),
    );
    return Response.json({ sent: due.length });
  } catch (e) {
    console.error("birthday reminders failed", (e as Error).message?.slice(0, 300));
    return Response.json({ error: "unavailable" }, { status: 503 });
  }
}
