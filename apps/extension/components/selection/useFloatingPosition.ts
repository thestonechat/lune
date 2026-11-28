import { useEffect, useState, type CSSProperties } from 'react';

const MARGIN = 8;
const GAP = 8;
/** Fallback corner when there is no selection to anchor to (context menu on a collapsed selection). */
const CORNER = 16;

export interface FloatingBox {
  width: number;
  /** Expected height; the element grows away from the anchor, so this only decides above vs. below. */
  height: number;
  /** Prefer sitting right after the range on its own line, when nothing follows it there (inline chips). */
  beside?: boolean;
}

export interface FloatingPosition {
  style: CSSProperties;
  /** The anchor is scrolled out of view (the element is clamped to the viewport edge). */
  offscreen: boolean;
  /** Placed on the range's line, right after it. */
  beside: boolean;
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

/** Where the selection ends — the last line box, so multi-line selections anchor at the cursor, not the block. */
function endRect(range: Range): DOMRect | null {
  if (!range.startContainer.isConnected) return null;
  const rects = [...range.getClientRects()].filter((r) => r.width > 0 || r.height > 0);
  const rect = rects[rects.length - 1] ?? range.getBoundingClientRect();
  return rect.width > 0 || rect.height > 0 ? rect : null;
}

/** The nearest block around a node (the line box's container). */
function blockOf(node: Node): Element | null {
  let element = node instanceof Element ? node : node.parentElement;
  while (element?.parentElement && getComputedStyle(element).display.startsWith('inline')) element = element.parentElement;
  return element;
}

/** Whether anything visible follows the range on the line it ends on (then a chip there would cover it). */
function lineGoesOn(range: Range, end: DOMRect): boolean {
  const block = blockOf(range.endContainer);
  if (!block) return true;
  const rest = document.createRange();
  rest.setStart(range.endContainer, range.endOffset);
  rest.setEnd(block, block.childNodes.length);
  return [...rest.getClientRects()].some((r) => r.width > 1 && r.top < end.bottom - 2 && r.bottom > end.top + 2);
}

function place(range: Range | null, { width, height, beside }: FloatingBox): FloatingPosition {
  const vw = Math.min(innerWidth, document.documentElement.clientWidth || innerWidth);
  const vh = innerHeight;
  const end = range && endRect(range);
  if (!end) {
    return { style: { top: CORNER, left: Math.max(MARGIN, vw - width - CORNER), maxHeight: vh - CORNER * 2, transformOrigin: 'top right' }, offscreen: false, beside: false };
  }
  const offscreen = end.bottom < 0 || end.top > vh || end.right < 0 || end.left > vw;
  if (beside && range && end.right + GAP + width <= vw - MARGIN && !lineGoesOn(range, end)) {
    return { style: { top: end.top + (end.height - height) / 2, left: end.right + GAP, transformOrigin: 'left center' }, offscreen, beside: true };
  }
  const left = clamp(end.right - 20, MARGIN, vw - width - MARGIN);
  const below = vh - end.bottom - GAP - MARGIN;
  const above = end.top - GAP - MARGIN;
  if (below >= height || below >= above) {
    const top = clamp(end.bottom + GAP, MARGIN, vh - MARGIN - height);
    return { style: { top, left, maxHeight: vh - top - MARGIN, transformOrigin: 'top left' }, offscreen, beside: false };
  }
  const bottom = clamp(vh - end.top + GAP, MARGIN, vh - MARGIN - height);
  return { style: { bottom, left, maxHeight: vh - bottom - MARGIN, transformOrigin: 'bottom left' }, offscreen, beside: false };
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
