"use client";
import { useEffect } from "react";
import { useAccount } from "@/lib/chain/account";
import { startLive } from "@/lib/social/live";

/** One realtime connection for the whole app (root layout). Only when loading won't ask the wallet to sign. */
export function Live() {
  const { profile, canRead } = useAccount();
  const me = canRead ? profile?.address : undefined;
  useEffect(() => (me ? startLive(me) : undefined), [me]);
  return null;
}
