"use client";

import { isSolanaAddress } from "@lune/core/types";
import { haptic } from "@lune/ui/wallet";
import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** The Shape Detection API (Safari 17+ behind no flag on iOS, Chrome on Android); not in TypeScript's DOM lib yet. */
type Detector = { detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]> };
type DetectorCtor = new (options: { formats: string[] }) => Detector;
const detectorCtor = () => (typeof window === "undefined" ? undefined : (window as Window & { BarcodeDetector?: DetectorCtor }).BarcodeDetector);

/** Whether this browser can scan QR codes (decide after hydration). */
export const canScanQr = () => !!detectorCtor();

/** `solana:<address>[?amount=…]` (Solana Pay) or a bare address → the address. */
export function addressFromQr(raw: string): string | null {
  const text = raw.trim();
  const body = /^solana:/i.test(text) ? (text.slice(7).split("?")[0] ?? "") : text;
  return isSolanaAddress(body) ? body : null;
}

/** Full-screen camera that reads the first Solana address QR it sees. */
export function QrScanner({ open, onClose, onScan }: { open: boolean; onClose: () => void; onScan: (address: string) => void }) {
  return createPortal(
    <AnimatePresence>{open && <Camera onClose={onClose} onScan={onScan} />}</AnimatePresence>,
    document.body,
  );
}

function Camera({ onClose, onScan }: { onClose: () => void; onScan: (address: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [wrongCode, setWrongCode] = useState(false);
  const done = useRef({ onScan });
  useEffect(() => {
    done.current = { onScan };
  });

  useEffect(() => {
    const Ctor = detectorCtor();
    if (!Ctor) return;
    const detector = new Ctor({ formats: ["qr_code"] });
    let stream: MediaStream | null = null;
    let frame = 0;
    let busy = false;
    let stopped = false;

    const tick = async () => {
      const node = video.current;
      if (stopped || !node) return;
      if (!busy && node.readyState >= 2) {
        busy = true;
        try {
          const codes = await detector.detect(node);
          const address = codes.map((c) => addressFromQr(c.rawValue)).find(Boolean);
          if (address && !stopped) {
            stopped = true;
            haptic([10, 40, 20]);
            done.current.onScan(address);
            return;
          }
          if (codes.length) setWrongCode(true);
        } catch {
          // A frame the detector couldn't read: try the next one.
        }
        busy = false;
      }
      frame = requestAnimationFrame(tick);
    };

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment" }, audio: false })
      .then(async (s) => {
        stream = s;
        if (stopped || !video.current) return;
        video.current.srcObject = s;
        await video.current.play();
        frame = requestAnimationFrame(tick);
      })
      .catch(() => setError("Camera access is off. Allow it in Settings, or paste the address instead."));

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="Scan a QR code"
      className="fixed inset-0 z-[60] flex flex-col bg-bg text-ink"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.15 } }}
    >
      <video ref={video} playsInline muted className="absolute inset-0 size-full object-cover" />
      <div className="relative flex items-center justify-end px-gutter pt-safe">
        <button type="button" onClick={onClose} aria-label="Close scanner" className="mt-2 inline-flex size-11 items-center justify-center rounded-full bg-bg/50 backdrop-blur">
          <X className="size-5" aria-hidden />
        </button>
      </div>
      <div className="relative flex flex-1 items-center justify-center">
        <motion.span
          aria-hidden
          className="size-64 rounded-[32px] border-2 border-ink/85 shadow-[0_0_0_100vmax_color-mix(in_oklab,var(--color-bg)_55%,transparent)]"
          initial={{ scale: 1.08, opacity: 0 }}
          animate={{ scale: 1, opacity: 1, transition: { type: "spring", damping: 22, stiffness: 260 } }}
        />
      </div>
      <p role="status" className="relative px-gutter pb-[max(env(safe-area-inset-bottom),32px)] text-center text-[15px] text-ink/85">
        {error ?? (wrongCode ? "That QR code isn't a Solana address." : "Point at a Solana address QR code")}
      </p>
    </motion.div>
  );
}
