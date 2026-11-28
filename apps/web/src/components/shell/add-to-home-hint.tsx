"use client";

import { Share, X } from "lucide-react";
import { useEffect, useState } from "react";

const KEY = "lune.a2hs.dismissed";

/** iOS Safari only: passkeys + web push need the installed PWA, so nudge once. */
export function AddToHomeHint() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone;
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(KEY) === "1";
    } catch {}
    setShow(ios && !standalone && !dismissed);
  }, []);

  if (!show) return null;
  const dismiss = () => {
    setShow(false);
    try {
      localStorage.setItem(KEY, "1");
    } catch {}
  };
  return (
    <div className="mb-4 flex items-center gap-3 rounded-card border border-accent/25 bg-accent-soft/60 p-3.5">
      <Share className="size-5 shrink-0 text-accent" aria-hidden />
      <p className="flex-1 text-[14px] leading-snug">
        Install Lune: tap <span className="font-medium">Share</span>, then <span className="font-medium">Add to Home Screen</span>.
      </p>
      <button type="button" onClick={dismiss} aria-label="Dismiss install hint" className="-m-2 inline-flex size-11 items-center justify-center rounded-full text-muted hover:text-ink">
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
