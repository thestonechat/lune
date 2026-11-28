"use client";

import { useState } from "react";

/**
 * A token's logo as a large, faint watermark in the card's top-right corner, fading out toward the content.
 * It lives in its own absolutely positioned layer (explicit size, no intrinsic dimensions), so a loading or oddly sized
 * image can never change the card's layout.
 */
export function TokenWatermark({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[inherit] select-none">
      <img
        src={src}
        alt=""
        width={176}
        height={176}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="absolute -top-10 -right-10 block size-44 max-w-none rounded-full object-cover opacity-[0.14] [mask-image:radial-gradient(closest-side,black_35%,transparent)]"
      />
    </span>
  );
}

/** Small round token logo with the symbol's initial as a fallback. */
export function TokenIcon({ src, symbol }: { src: string | null; symbol: string }) {
  const [failed, setFailed] = useState(false);
  if (src && !failed)
    return <img src={src} alt="" aria-hidden referrerPolicy="no-referrer" onError={() => setFailed(true)} className="size-7 shrink-0 rounded-full bg-surface-2 object-cover" />;
  return (
    <span aria-hidden className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-accent-soft font-mono text-[12px] font-medium text-accent">
      {symbol.charAt(0)}
    </span>
  );
}
