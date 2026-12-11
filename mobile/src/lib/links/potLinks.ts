
import type { Address } from "@solana/kit";
import { toAddress, WEB_URL } from "../chain/chain";

// Pot links: anyone can add to a pot, so the link is just its id. No invite key needed.
export const potLinkUrl = (id: Address) => `${WEB_URL}/pot/join#${id}`;

/** "#<id>" → pot id or null. */
export const parsePotLink = (fragment: string): Address | null => toAddress(fragment.trim().replace(/^#/, ""));
