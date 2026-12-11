import type { Address } from "@solana/kit";
import { ZERO } from "./chain";
import { nameOf, shortAddr } from "./names";
import { CHORE_MARK, type KinEvent } from "./programs";

// Money moving in/out of held money or an allowance goes to a Kin record's account, which has no @name.
// This turns it into what the payment was *for*, read from the Kin events in the same payment.

const names = new Map<string, Promise<string>>();
export const at = (a: Address) => {
  if (!names.has(a)) names.set(a, nameOf(a).then((n) => (n ? `@${n}` : shortAddr(a))).catch(() => shortAddr(a)));
  return names.get(a)!;
};

/** Label for a payment that carried Kin `events`, or null if it carried none. `dir` is from my side. */
export async function describe(events: KinEvent[], dir: "in" | "out"): Promise<string | null> {
  for (const ev of events) {
    switch (ev.name) {
      case "EscrowCreated": {
        const e = ev.data;
        if (e.claimKey !== ZERO) return "Payment link";
        const to = await at(e.to);
        if (Number(e.unlockAt) === CHORE_MARK) return `Chore for ${to}`;
        if (e.unlockAt > 0n) return `Gift for ${to}`;
        if (e.approver === e.sender) return `Emergency fund for ${to}`;
        return e.approver !== ZERO ? `Held for ${to} until OK'd` : `Held for ${to}`;
      }
      case "EscrowSettled":
        if (ev.data.kind >= 2) return "Returned to you"; // refunded / not OK'd
        return dir === "in" ? (ev.data.kind === 1 ? "From a payment link" : "Held money for you") : "Held money paid out";
      case "StreamCreated":
        return `Allowance for ${await at(ev.data.payee)}`;
      case "StreamWithdrawn":
        return "Allowance";
      case "StreamCancelled":
        return "Allowance stopped";
    }
  }
  return null;
}
