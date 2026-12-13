import type { Address } from "@solana/kit";
import { api } from "./contacts";
import { formatMoney } from "../chain/money";

// Chat client (web app/src/lib/social/live.ts, minus Pusher: mobile polls).

export type ChatKind = "text" | "request" | "payment";
export type ChatMessage = {
  id: string; from: Address; to: Address; body: string; kind: ChatKind; ref: string; at: number; read?: boolean;
  req?: { amount: string; note: string; status: "open" | "paid" | "declined"; due: number | null } | null;
};
export type Thread = { with: { address: Address; name: string }; last: ChatMessage; unread: number; status: "ok" | "request" | "blocked" };
/** A message on screen: optimistic drafts are `pending` until the server answers, `failed` if it didn't. */
export type Shown = ChatMessage & { pending?: boolean; failed?: boolean };

export const listThreads = () => api<Thread[]>("/api/messages/threads");
export const listMessages = (withAddr: Address) => api<ChatMessage[]>(`/api/messages?with=${withAddr}`);
export const sendMessage = (to: Address, body: string) => api<ChatMessage>("/api/messages", "POST", { to, body });
export const markThreadRead = (withAddr: Address) => api("/api/messages/read", "POST", { with: withAddr }).catch(() => {});

/** Optimistic text bubble shown until the server answers. */
export function draft(from: Address, to: Address, body: string, id?: string): Shown {
  const at = Date.now();
  return { id: id ?? `tmp-${at}`, from, to, body, kind: "text", ref: "", at, pending: true };
}

/** Server messages + local drafts the server doesn't have yet, oldest first, one per id. */
export function mergeMessages(server: ChatMessage[], drafts: Shown[]): Shown[] {
  const byId = new Map<string, Shown>(drafts.map((d) => [d.id, d]));
  for (const m of server) byId.set(m.id, m); // server copy wins
  return [...byId.values()].sort((a, b) => a.at - b.at);
}

/** One-line preview of the last message. */
export function preview(m: ChatMessage, me?: string): string {
  const mine = m.from === me;
  if (m.kind === "payment") return `${mine ? "You paid" : "Paid you"} ${formatMoney(BigInt(m.ref || "0"))}`;
  if (m.kind === "request") return `${mine ? "You asked for money" : "Asked you for money"}${m.body ? ` · ${m.body}` : ""}`;
  return `${mine ? "You: " : ""}${m.body}`;
}

/** Human copy for a failed send (api() throws `network: contacts <status>`). */
export const sendError = (e: unknown) => {
  const s = String(e);
  return s.includes("403") ? "You can't message each other right now." : s.includes("429") ? "Slow down a little. Try again in a minute." : "Message didn't send. Tap it to try again.";
};
