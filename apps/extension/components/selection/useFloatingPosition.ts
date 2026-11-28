import { useEffect, useState, type CSSProperties } from 'react';

const MARGIN = 8;
const GAP = 8;
/** Fallback corner when there is no selection to anchor to (context menu on a collapsed selection). */
const CORNER = 16;

export interface FloatingBox {
  width: number;
  /** Expected height; the element grows away from the anchor, so this only decides above vs. below. */
  height: number;
}

export interface FloatingPosition {
  style: CSSProperties;
  /** The anchor is scrolled out of view (the element is clamped to the viewport edge). */
  offscreen: boolean;
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

/** Where the selection ends — the last line box, so multi-line selections anchor at the cursor, not the block. */
function endRect(range: Range): DOMRect | null {
  if (!range.startContainer.isConnected) return null;
  const rects = [...range.getClientRects()].filter((r) => r.width > 0 || r.height > 0);
  const rect = rects[rects.length - 1] ?? range.getBoundingClientRect();
  return rect.width > 0 || rect.height > 0 ? rect : null;
}

function place(range: Range | null, { width, height }: FloatingBox): FloatingPosition {
  const vw = Math.min(innerWidth, document.documentElement.clientWidth || innerWidth);
  const vh = innerHeight;
  const end = range && endRect(range);
  if (!end) {
    return { style: { top: CORNER, left: Math.max(MARGIN, vw - width - CORNER), maxHeight: vh - CORNER * 2, transformOrigin: 'top right' }, offscreen: false };
  }
  const left = clamp(end.right - 20, MARGIN, vw - width - MARGIN);
  const offscreen = end.bottom < 0 || end.top > vh || end.right < 0 || end.left > vw;
  const below = vh - end.bottom - GAP - MARGIN;
  const above = end.top - GAP - MARGIN;
  if (below >= height || below >= above) {
    const top = clamp(end.bottom + GAP, MARGIN, vh - MARGIN - height);
    return { style: { top, left, maxHeight: vh - top - MARGIN, transformOrigin: 'top left' }, offscreen };
  }
  const bottom = clamp(vh - end.top + GAP, MARGIN, vh - MARGIN - height);
  return { style: { bottom, left, maxHeight: vh - bottom - MARGIN, transformOrigin: 'bottom left' }, offscreen };
}

/**
 * Fixed-position style for a floating element next to the end of `range`, clamped to the viewport and kept in place
 * while the page (or any scroll container) scrolls or resizes. Anchors with `bottom` when above, so growth never
 * covers the selection.
 */
export function useFloatingPosition(range: Range | null, box: FloatingBox): FloatingPosition {
  const [, setFrame] = useState(0);

  useEffect(() => {
    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        setFrame((n) => n + 1);
      });
    };
    addEventListener('scroll', schedule, { capture: true, passive: true });
    addEventListener('resize', schedule, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener('scroll', schedule, { capture: true });
      removeEventListener('resize', schedule);
    };
  }, []);

  return place(range, box);
}
