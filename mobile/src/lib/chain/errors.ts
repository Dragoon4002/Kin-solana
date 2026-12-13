import {
  isSolanaError,
  SOLANA_ERROR__BLOCK_HEIGHT_EXCEEDED,
  SOLANA_ERROR__INSTRUCTION_ERROR__CUSTOM,
  SOLANA_ERROR__INSTRUCTION_ERROR__INSUFFICIENT_FUNDS,
  SOLANA_ERROR__TRANSACTION_ERROR__ACCOUNT_NOT_FOUND,
  SOLANA_ERROR__TRANSACTION_ERROR__INSUFFICIENT_FUNDS_FOR_FEE,
  SOLANA_ERROR__TRANSACTION_ERROR__INVALID_ACCOUNT_FOR_FEE,
} from "@solana/kit";

// Kin program errors (solana/programs/kin/src/error.rs, Anchor custom codes from 6000).
const KIN: Record<number, string> = {
  6000: "That name isn't allowed. Use 3–20 letters, numbers or _.",
  6001: "Enter an amount above zero.",
  6002: "Those dates don't work. Pick another time.",
  6003: "This money isn't ready yet. Check back on the date.",
  6004: "Waiting for an OK first.",
  6005: "This has expired. The money went back safely.",
  6006: "You can take this back once it expires.",
  6007: "This money is for someone else.",
  6008: "Only the right person can do this.",
  6009: "This link can't be used that way.",
  6010: "Nothing to collect yet. Check back soon.",
  6011: "That amount is too large.",
  6012: "The shares must add up to 100%.",
  6013: "Something's out of date. Refresh and try again.",
  6014: "Those settings don't work. Try other numbers.",
  6015: "You're not in this circle.",
  6016: "You're already in this circle.",
  6017: "You already paid this round.",
  6018: "This circle hasn't started yet.",
  6019: "This circle already started.",
  6020: "This circle is full.",
  6021: "This round already closed. Refresh and try again.",
  6022: "This round isn't over yet.",
  6023: "You missed a payment, so this round is closed to you.",
  6024: "They already accepted this, so it can't be sent back.",
  6025: "That's your own red packet. Share it with family and friends.",
  6026: "All the shares in this red packet are taken.",
  3012: "Not enough in your balance.", // Anchor AccountNotInitialized: payer has no dollar account yet
};
const NEED_SOL = "Your account needs a little more to cover the network fee. Tap Get test money, then try again.";
const NOT_ENOUGH = "Not enough in your balance.";

/** Every error in the cause chain (kit nests the real reason under plan/simulation errors). */
function chain(e: unknown): unknown[] {
  const out: unknown[] = [];
  for (let x = e, i = 0; x && i < 8; i++) {
    out.push(x);
    x = (x as { cause?: unknown }).cause ?? (x as { context?: { cause?: unknown } }).context?.cause;
  }
  return out;
}

/** Map any failure to human copy (kin-copy skill). Never show err.message. */
export function humanError(e: unknown): string {
  for (const x of chain(e)) {
    if (isSolanaError(x, SOLANA_ERROR__INSTRUCTION_ERROR__CUSTOM)) {
      const code = Number(x.context.code);
      if (KIN[code]) return KIN[code];
      if (code === 1) return NOT_ENOUGH; // token program: insufficient funds
      if (code === 0) return "That name is taken. Try another."; // system program: account already in use (name / record exists)
    }
    if (isSolanaError(x, SOLANA_ERROR__INSTRUCTION_ERROR__INSUFFICIENT_FUNDS)) return NOT_ENOUGH;
    if (isSolanaError(x, SOLANA_ERROR__TRANSACTION_ERROR__INSUFFICIENT_FUNDS_FOR_FEE) || isSolanaError(x, SOLANA_ERROR__TRANSACTION_ERROR__ACCOUNT_NOT_FOUND) || isSolanaError(x, SOLANA_ERROR__TRANSACTION_ERROR__INVALID_ACCOUNT_FOR_FEE)) return NEED_SOL;
    if (isSolanaError(x, SOLANA_ERROR__BLOCK_HEIGHT_EXCEEDED)) return "That took too long. Let's try again.";
  }
  const msg = chain(e).map((x) => (x instanceof Error ? x.message : String(x))).join(" ");
  if (/no wallet/i.test(msg)) return "Install a Solana wallet app (like Phantom or Solflare) to use Kin.";
  if (/reject|denied|cancel|declined/i.test(msg)) return "Cancelled. Nothing was sent.";
  if (/insufficient lamports|insufficient funds for (fee|rent)/i.test(msg)) return NEED_SOL;
  if (/insufficient/i.test(msg)) return NOT_ENOUGH;
  if (/already opened/i.test(msg)) return "You already opened this red packet.";
  if (/invite used/i.test(msg)) return "This invite link was already used. Ask for a new one.";
  if (/expired|deadline/i.test(msg)) return "That took too long. Let's try again.";
  if (/name not found/i.test(msg)) return "No one on Kin with that name yet. Send a link instead?";
  if (/fetch|network|timeout/i.test(msg)) return "Couldn't send right now. Your money is safe — try again.";
  return "Couldn't finish that. Try again.";
}
