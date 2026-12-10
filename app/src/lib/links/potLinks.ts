"use client";
import type { Address } from "@solana/kit";
import { toAddress } from "../chain/chain";

// Pot links: anyone can add to a pot, so the link is just its id. No invite key needed.
export const potLinkUrl = (id: Address) => `${location.origin}/pot/join#${id}`;

/** "#<id>" → pot id or null. */
export const parsePotLink = (fragment: string): Address | null => toAddress(fragment.trim().replace(/^#/, ""));
