import { useCallback, useEffect, useRef, useState } from 'react';
import { parseSolanaAddress } from '@/lib/address';

export interface PageSelection {
  /** Trimmed selected text (capped at the side panel's 4000-char limit). */
  text: string;
  kind: 'address' | 'text';
  /** Detached copy — stays valid (and positionable) after the selection collapses. */
  range: Range;
}

const MIN_ASK_LENGTH = 3;
const MAX_ASK_LENGTH = 4000;
const SETTLE_MS = 180;

/** Inside our UI — the host itself, or (where the browser exposes shadow nodes) a node in its shadow tree. */
function isOurs(node: Node, host: Node | null): boolean {
  if (!host) return false;
  const root = node.getRootNode();
  return node === host || host.contains(node) || (root instanceof ShadowRoot && root.host === host);
}

/**
 * The page selection Lune should react to, or null. Ignores selections inside `host` (our own UI) and form fields;
 * plain text inside editable areas is skipped as noise, but addresses there (Notion, docs) still count.
 */
export function readPageSelection(host: Node | null): PageSelection | null {
  const selection = document.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  const node = range.commonAncestorContainer;
  const element = node instanceof Element ? node : node.parentElement;
  if (!element || isOurs(node, host) || element.closest('input, textarea, select')) return null;
  const text = selection.toString().trim();
  if (parseSolanaAddress(text)) return { text, kind: 'address', range: range.cloneRange() };
  if (text.length < MIN_ASK_LENGTH || (element instanceof HTMLElement && element.isContentEditable)) return null;
  return { text: text.slice(0, MAX_ASK_LENGTH), kind: 'text', range: range.cloneRange() };
}

const sameSelection = (a: PageSelection | null, b: PageSelection | null) =>
  a === b ||
  (!!a &&
    !!b &&
    a.text === b.text &&
    a.range.startContainer === b.range.startContainer &&
    a.range.startOffset === b.range.startOffset &&
    a.range.endContainer === b.range.endContainer &&
    a.range.endOffset === b.range.endOffset);

/**
 * Tracks the page selection: settles after mouse/keyboard selection ends (never mid-drag), clears on collapse or a
 * press outside `host`. `dismiss()` hides the current selection until it changes (Escape, or after opening the card).
 */
export function useSelectionAnchor(host: Node | null) {
  const [selection, setSelection] = useState<PageSelection | null>(() => readPageSelection(host));
  const dismissed = useRef<string | null>(null);

  const dismiss = useCallback(() => {
    dismissed.current = readPageSelection(host)?.text ?? null;
    setSelection(null);
  }, [host]);

  useEffect(() => {
    let timer = 0;
    let pressed = false;

    const update = () => {
      const next = readPageSelection(host);
      if (next?.text !== dismissed.current) dismissed.current = null;
      const visible = next && next.text !== dismissed.current ? next : null;
      setSelection((prev) => (sameSelection(prev, visible) ? prev : visible));
    };
    const schedule = (delay: number) => {
      clearTimeout(timer);
      timer = window.setTimeout(update, delay);
    };
    const isInside = (event: Event) => !!host && event.composedPath().includes(host);

    const onPointerDown = (event: PointerEvent) => {
      if (isInside(event)) return;
      pressed = true;
      setSelection(null);
    };
    const onPointerUp = (event: PointerEvent) => {
      if (isInside(event)) return;
      pressed = false;
      schedule(0);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (!isInside(event)) schedule(60);
    };
    const onSelectionChange = () => {
      if (!pressed) schedule(SETTLE_MS);
    };

    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('pointerup', onPointerUp, true);
    document.addEventListener('keyup', onKeyUp, true);
    document.addEventListener('selectionchange', onSelectionChange);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('pointerup', onPointerUp, true);
      document.removeEventListener('keyup', onKeyUp, true);
      document.removeEventListener('selectionchange', onSelectionChange);
    };
  }, [host]);

  return { selection, dismiss };
}
