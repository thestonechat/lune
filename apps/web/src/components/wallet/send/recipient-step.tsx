"use client";

import type { Counterparty } from "@lune/core/contracts";
import { RecipientField, RecipientList } from "@lune/ui/wallet";
import { useState } from "react";
import { useHydrated } from "@/hooks/use-hydrated";
import { useRecipients } from "@/hooks/use-send";
import { canScanQr, QrScanner } from "./qr-scanner";

/** Step 1: search contacts, pick a recent, paste or scan an address. */
export function RecipientStep({ query, onQuery, onPick }: { query: string; onQuery: (text: string) => void; onPick: (recipient: Counterparty) => void }) {
  const recipients = useRecipients(query);
  const hydrated = useHydrated();
  const [scanning, setScanning] = useState(false);
  const scan = hydrated && canScanQr();

  return (
    <div className="space-y-5">
      <RecipientField value={query} onChange={onQuery} onScan={scan ? () => setScanning(true) : undefined} />
      <RecipientList query={query} {...recipients} onPick={onPick} />
      {scan && (
        <QrScanner
          open={scanning}
          onClose={() => setScanning(false)}
          onScan={(address) => {
            setScanning(false);
            onQuery(address);
          }}
        />
      )}
    </div>
  );
}
