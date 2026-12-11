import type { Address } from "@solana/kit";

// Shared with app/src/components/social/PersonPicker.tsx and components/kinko/Kinko.tsx (web).
export type Person = { address: Address; name: string };
export type Look = { skin: string; expression: string; accessories: string[] };
export const DEFAULT_LOOK: Look = { skin: "classic", expression: "smile", accessories: [] };
