import { Check, Copy, Share } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "../../chat/format";
import { haptic, useCopy } from "../hooks";
import { Shimmer, Toast, WalletButton } from "../primitives";
import { QrCode } from "./QrCode";

/** The address in four-character groups on two balanced rows, so it can be read aloud and compared at a glance. */
function grouped(address: string): [string, string] {
  const groups = address.match(/.{1,4}/g) ?? [address];
  const half = Math.ceil(groups.length / 2);
  return [groups.slice(0, half).join(" "), groups.slice(half).join(" ")];
}

/**
 * Receive: the vault address as a QR (Lune mark in the middle), the full address in mono with copy, and the share sheet
 * where the browser has one (the phone). `address` null = still loading.
 */
export function ReceivePanel({ address, compact = false }: { address: string | null; compact?: boolean }) {
  const { copied, copy } = useCopy();
  const [toast, setToast] = useState(0);
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare(!compact && typeof navigator !== "undefined" && typeof navigator.share === "function"), [compact]);

  const onCopy = async () => {
    if (address && (await copy(address))) setToast((n) => n + 1);
  };
  const onShare = async () => {
    if (!address) return;
    haptic();
    try {
      await navigator.share({ title: "My Lune address", text: address });
    } catch {
      // Dismissed or blocked: nothing to undo.
    }
  };

  return (
    <div className="flex flex-col items-center text-center">
      <div className={cn("rounded-[28px] bg-white p-3 shadow-[0_24px_60px_-28px_rgb(0_0_0/0.6)]", compact ? "w-[208px]" : "w-[min(78vw,300px)]")}>
        {address ? <QrCode value={`solana:${address}`} label="QR code of your wallet address" className="animate-wallet-reveal" /> : <Shimmer className="aspect-square w-full rounded-[18px]" />}
      </div>

      <button
        type="button"
        onClick={onCopy}
        disabled={!address}
        aria-label="Copy address"
        className={cn("mt-6 rounded-xl px-3 py-1.5 font-mono leading-relaxed text-ink transition-colors hover:bg-surface-2", compact ? "text-[13px]" : "text-[15px]")}
      >
        {address ? grouped(address).map((row) => <span key={row} className="block whitespace-nowrap">{row}</span>) : <Shimmer className="mx-auto h-5 w-60" />}
      </button>

      <div className={cn("mt-5 grid w-full gap-2.5", canShare ? "grid-cols-2" : "grid-cols-1", compact ? "max-w-[300px]" : "max-w-[340px]")}>
        <WalletButton variant={copied ? "accent" : "primary"} size={compact ? "md" : "lg"} onClick={onCopy} disabled={!address} aria-live="polite">
          {copied ? <Check key="copied" aria-hidden className="shrink-0 animate-wallet-pop" /> : <Copy key="copy" aria-hidden className="shrink-0" />}
          {copied ? "Copied" : "Copy address"}
        </WalletButton>
        {canShare && (
          <WalletButton variant="secondary" size="lg" onClick={onShare} disabled={!address}>
            <Share aria-hidden />
            Share
          </WalletButton>
        )}
      </div>

      <p className={cn("mt-5 max-w-[300px] text-muted text-pretty", compact ? "text-[12px]" : "text-[13px]")}>Send SOL or any Solana token to this address.</p>

      <Toast id={toast}>
        <Check aria-hidden />
        Address copied
      </Toast>
    </div>
  );
}
