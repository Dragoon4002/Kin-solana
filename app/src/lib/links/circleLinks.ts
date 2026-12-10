"use client";
import type { Address } from "@solana/kit";
import { toAddress } from "../chain/chain";

// Circle links: anyone may take the next open seat (tx.joinCircle) until it's full, so the link is just its id.
export const circleLinkUrl = (id: Address) => `${location.origin}/circle/join#${id}`;

/** "#<id>" → circle id or null. */
export const parseCircleLink = (fragment: string): Address | null => toAddress(fragment.trim().replace(/^#/, ""));
