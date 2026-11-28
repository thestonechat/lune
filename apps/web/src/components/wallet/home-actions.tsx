"use client";

import { ActionRow, type WalletAction } from "@lune/ui/wallet";
import { useRouter } from "next/navigation";

const ROUTES = { send: "/send", swap: "/swap", receive: "/receive" } as const satisfies Record<WalletAction, string>;

/** Send · Swap · Receive under the balance; routes are prefetched on hover / touch so the flow opens instantly. */
export function HomeActions() {
  const router = useRouter();
  return <ActionRow onAction={(action) => router.push(ROUTES[action])} onIntent={(action) => router.prefetch(ROUTES[action])} />;
}
