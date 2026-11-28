"use client";

import type { Counterparty } from "@lune/core/contracts";
import { isSolanaAddress } from "@lune/core/types";
import { RecipientField, RecipientList } from "@lune/ui/wallet";
import { useState } from "react";
import { QrScanner } from "@/components/ui/qr-scanner";
import { useRecipients } from "@/hooks/use-send";

/** `solana:<address>[?amount=…]` (Solana Pay) or a bare address → the address; anything else → null. */
export function addressFromQr(raw: string): string | null {
  const text = raw.trim();
  const body = /^solana:/i.test(text) ? (text.slice(7).split("?")[0] ?? "") : text;
  return isSolanaAddress(body) ? body : null;
}

/** Step 1: search contacts, pick a recent, paste or scan an address. */
export function RecipientStep({ query, onQuery, onPick }: { query: string; onQuery: (text: string) => void; onPick: (recipient: Counterparty) => void }) {
  const recipients = useRecipients(query);
  const [scanning, setScanning] = useState(false);

  return (
    <div className="space-y-5">
      <RecipientField value={query} onChange={onQuery} onScan={() => setScanning(true)} />
      <RecipientList query={query} {...recipients} onPick={onPick} />
      <QrScanner
        open={scanning}
        onClose={() => setScanning(false)}
        onScan={(address: string) => {
          setScanning(false);
          onQuery(address);
        }}
        parse={addressFromQr}
        prompt="Point at a Solana address QR code"
        wrongCode="That QR code isn't a Solana address"
      />
    </div>
  );
}
