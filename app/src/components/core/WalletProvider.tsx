"use client";
import { ClientProvider } from "@solana/react";
import type { ReactNode } from "react";
import { client } from "@/lib/chain/account";

/** One Kit client (wallet + devnet RPC) for the app; `useClient<AppClient>()` reads it. */
export function WalletProvider({ children }: { children: ReactNode }) {
  return <ClientProvider client={client}>{children}</ClientProvider>;
}
