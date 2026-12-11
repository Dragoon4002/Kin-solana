import { randomUUID } from "node:crypto";
import Pusher from "pusher";
import webpush from "web-push";
import type { Address } from "@solana/kit";

// Push notifications: web (VAPID via web-push) + Android/iOS app (Expo push service).
// Subscriptions: (:Person {address})-[:PUSH]->(:PushSub {id, kind, json, at}); id = web endpoint or Expo token.
// graph is imported lazily inside the functions that need it. Payment alerts are sent by /api/contacts/paid.

export type Msg = { title: string; body: string; url?: string; tag?: string };
type Sub = { id: string; kind: "web" | "expo"; json: string };

let vapid: boolean | null = null;
function vapidReady(): boolean {
  if (vapid !== null) return vapid;
  const { NEXT_PUBLIC_VAPID_PUBLIC_KEY: pub, VAPID_PRIVATE_KEY: priv, VAPID_SUBJECT: subject } = process.env;
  vapid = Boolean(pub && priv && subject);
  if (vapid) webpush.setVapidDetails(subject!, pub!, priv!);
  return vapid;
}

let pusher: Pusher | null | undefined;
const getPusher = () => {
  if (pusher === undefined) {
    const { PUSHER_APP_ID: appId, NEXT_PUBLIC_PUSHER_KEY: key, PUSHER_SECRET: secret, NEXT_PUBLIC_PUSHER_CLUSTER: cluster } = process.env;
    pusher = appId && key && secret && cluster ? new Pusher({ appId, key, secret, cluster, useTLS: true }) : null;
  }
  return pusher;
};

/** Realtime event on `private-user-<lowercase address>` (Pusher). No-op without PUSHER_* env. Never throws. */
export async function live(to: Address | string, event: "message" | "notification", data: unknown): Promise<void> {
  await getPusher()?.trigger(`private-user-${to.toLowerCase()}`, event, data).catch(() => {});
}

/** Signed Pusher auth for my own channel only; null when Pusher is off or it's someone else's channel. */
export function pusherAuth(me: Address, socketId: string, channel: string) {
  const p = getPusher();
  return p && channel === `private-user-${me.toLowerCase()}` ? p.authorizeChannel(socketId, channel) : null;
}

/** Expo push to app tokens; resolves to the tokens Expo says are gone. Never throws. */
export async function sendExpo(tokens: string[], msg: Msg): Promise<string[]> {
  if (!tokens.length) return [];
  try {
    const r = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(tokens.map((to) => ({ to, title: msg.title, body: msg.body, data: { url: msg.url }, sound: "default", priority: "high" }))),
    });
    const j = (await r.json()) as { data?: { details?: { error?: string } }[] };
    return tokens.filter((_, i) => j.data?.[i]?.details?.error === "DeviceNotRegistered");
  } catch {
    return [];
  }
}

/**
 * Send `msg` to every device of `to`, and (unless `inbox: false`) keep it in their notification center
 * (:Person)-[:INBOX]->(:Notification {id, title, body, url, at, read}) + realtime `notification` event.
 * Never throws. Drops subscriptions the push service says are gone.
 */
export async function notify(to: Address | string, msg: Msg, { inbox = true } = {}): Promise<void> {
  try {
    const { graphEnabled, q } = await import("./graph");
    if (!graphEnabled()) return;
    if (inbox) {
      const n = { id: randomUUID(), title: msg.title, body: msg.body, url: msg.url ?? "/home", at: Date.now() };
      await q(
        `MATCH (p:Person {address: $a}) // never create a Person just to notify a bare address
         CREATE (p)-[:INBOX]->(:Notification {id: $n.id, title: $n.title, body: $n.body, url: $n.url, at: $n.at, read: false})`,
        { a: to, n },
      );
      await live(to, "notification", n);
    }
    const subs = await q<Sub>("MATCH (:Person {address: $a})-[:PUSH]->(s:PushSub) RETURN s.id AS id, s.kind AS kind, s.json AS json", {
      a: to,
    });
    const dead: string[] = [];
    const web = vapidReady() ? subs.filter((s) => s.kind === "web") : [];
    const expo = subs.filter((s) => s.kind === "expo");
    await Promise.all([
      ...web.map((s) =>
        webpush.sendNotification(JSON.parse(s.json), JSON.stringify(msg), { TTL: 3600, urgency: "high" }).catch((e: { statusCode?: number }) => {
          if (e.statusCode === 404 || e.statusCode === 410) dead.push(s.id);
        }),
      ),
      sendExpo(expo.map((s) => s.json), msg).then((gone) => dead.push(...gone)),
    ]);
    if (dead.length) await q("MATCH (s:PushSub) WHERE s.id IN $dead DETACH DELETE s", { dead });
  } catch {
    // ponytail: best effort — a missed alert never blocks money moving.
  }
}
