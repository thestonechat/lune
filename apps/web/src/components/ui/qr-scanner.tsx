"use client";

import { haptic } from "@lune/ui/wallet";
import { Check, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useHydrated } from "@/hooks/use-hydrated";
import { duration, easeOut, popSpring } from "./motion";

/**
 * Full-screen camera that reads QR codes in every browser, iOS Safari included (no BarcodeDetector there): jsQR on
 * downscaled video frames, loaded only when a scanner opens. `parse` turns a code's text into a value, or null when
 * it isn't the kind asked for: then `wrongCode` shows quietly and scanning goes on. The camera is released on close,
 * on success and while the page is hidden.
 */
export function QrScanner<T>(props: { open: boolean; onClose: () => void; onScan: (value: T) => void; parse: (raw: string) => T | null; prompt: string; wrongCode: string }) {
  const { open, ...camera } = props;
  // A portal needs the document: nothing to show before hydration anyway.
  if (!useHydrated()) return null;
  return createPortal(<AnimatePresence>{open && <Camera {...camera} />}</AnimatePresence>, document.body);
}

const DENIED = "Camera is off for Lune. Turn it on in Settings → Safari → Camera (or Settings → Lune) and try again.";
const NO_CAMERA = "No camera is available here. Type the code instead.";
/** Frames are decoded at most this wide, every SCAN_MS: plenty for a QR filling the viewfinder, cheap on a phone. */
const FRAME_WIDTH = 640;
const SCAN_MS = 120;

let decoder: Promise<typeof import("jsqr").default> | null = null;
const loadDecoder = () => (decoder ??= import("jsqr").then((m) => m.default));

const subscribeVisibility = (onChange: () => void) => (document.addEventListener("visibilitychange", onChange), () => document.removeEventListener("visibilitychange", onChange));

function Camera<T>({ onClose, onScan, parse, prompt, wrongCode }: { onClose: () => void; onScan: (value: T) => void; parse: (raw: string) => T | null; prompt: string; wrongCode: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [wrong, setWrong] = useState(false);
  const [found, setFound] = useState(false);
  const hidden = useSyncExternalStore(subscribeVisibility, () => document.hidden, () => false);
  const reduceMotion = useReducedMotion();
  const latest = useRef({ onScan, parse });
  useEffect(() => {
    latest.current = { onScan, parse };
  });

  // One camera session per visible stretch: hiding the page stops it, showing it again (still open) restarts it.
  useEffect(() => {
    if (hidden || found) return;
    let stream: MediaStream | null = null;
    let timer = 0;
    let stopped = false;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true });
    const release = () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };

    const scan = (decode: Awaited<ReturnType<typeof loadDecoder>>) => {
      const node = video.current;
      if (stopped || !node || !context) return;
      if (node.readyState >= 2 && node.videoWidth) {
        const scale = Math.min(1, FRAME_WIDTH / node.videoWidth);
        canvas.width = Math.round(node.videoWidth * scale);
        canvas.height = Math.round(node.videoHeight * scale);
        context.drawImage(node, 0, 0, canvas.width, canvas.height);
        const code = decode(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: "dontInvert" });
        if (code) {
          const value = latest.current.parse(code.data);
          if (value !== null) {
            release();
            haptic([10, 40, 20]);
            setFound(true);
            // Let the check land before the next screen takes over.
            window.setTimeout(() => latest.current.onScan(value), 420);
            return;
          }
          setWrong(true);
        }
      }
      timer = window.setTimeout(() => scan(decode), SCAN_MS);
    };

    if (!navigator.mediaDevices?.getUserMedia) setProblem(NO_CAMERA);
    else
      Promise.all([navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false }), loadDecoder()])
        .then(async ([s, decode]) => {
          stream = s;
          if (stopped || !video.current) return release();
          video.current.srcObject = s;
          await video.current.play();
          setProblem(null);
          scan(decode);
        })
        .catch((error: unknown) => {
          release();
          if (!stopped) setProblem(error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "SecurityError") ? DENIED : NO_CAMERA);
        });

    return release;
  }, [hidden, found]);

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="Scan a QR code"
      className="fixed inset-0 z-[60] flex flex-col bg-bg text-ink"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: duration.fast } }}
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
          className="relative size-64 overflow-hidden rounded-[32px] border-2 border-ink/85 shadow-[0_0_0_100vmax_color-mix(in_oklab,var(--color-bg)_55%,transparent)]"
          initial={{ scale: 1.08, opacity: 0 }}
          animate={{ scale: 1, opacity: 1, transition: { type: "spring", damping: 22, stiffness: 260 } }}
        >
          {/* Scanning: a soft line drifting down the viewfinder. Gone under reduced motion and once a code is read. */}
          {!reduceMotion && !found && !problem && (
            <motion.span
              className="absolute inset-x-5 top-0 h-0.5 rounded-full bg-accent/80 shadow-[0_0_12px_2px_color-mix(in_oklab,var(--color-accent)_45%,transparent)]"
              initial={{ y: 24, opacity: 0 }}
              animate={{ y: [24, 228], opacity: [0, 1, 1, 0] }}
              transition={{ duration: 2.2, ease: easeOut, repeat: Infinity, repeatDelay: 0.25 }}
            />
          )}
          <AnimatePresence>
            {found && (
              <motion.span className="absolute inset-0 flex items-center justify-center bg-bg/35" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <motion.span
                  className="inline-flex size-16 items-center justify-center rounded-full bg-ok text-bg"
                  initial={{ scale: 0.6, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1, transition: popSpring }}
                >
                  <Check className="size-8" strokeWidth={2.5} aria-hidden />
                </motion.span>
              </motion.span>
            )}
          </AnimatePresence>
        </motion.span>
      </div>
      <p role="status" className="relative px-gutter pb-[max(env(safe-area-inset-bottom),32px)] text-center text-[15px] text-ink/85 text-pretty">
        {problem ?? (found ? "Got it" : wrong ? wrongCode : prompt)}
      </p>
    </motion.div>
  );
}
