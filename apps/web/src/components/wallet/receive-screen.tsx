"use client";

import { ReceivePanel } from "@lune/ui/wallet";
import { Screen, ScreenHeader } from "@/components/ui/screen";
import { useWalletOverview } from "@/hooks/use-wallet";

/** Receive: the vault address (never the smart-account config address) as a QR, with copy and the share sheet. */
export function ReceiveScreen() {
  const { data } = useWalletOverview();
  return (
    <Screen tabbed={false}>
      <ScreenHeader title="Receive" back="/" inline />
      <ReceivePanel address={data?.wallet.vaultAddress ?? null} />
    </Screen>
  );
}
