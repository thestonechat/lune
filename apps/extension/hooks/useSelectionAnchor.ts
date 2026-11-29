import { useCallback, useEffect, useRef, useState } from 'react';
import { addressesIn, type PageAddress } from '@/components/selection/pageAddresses';
import { parseSolanaAddress } from '@/lib/address';

export interface PageSelection {
  /** Trimmed selected text. */
  text: string;
  /** Detached copy — stays valid after the selection collapses. */
  range: Range;
  /** The Solana addresses inside it (at least one), each with its own range. */
  addresses: PageAddress[];
}

const SETTLE_MS = 180;

const BASE58 = /[1-9A-HJ-NP-Za-km-z]/;

/** The characters just outside the range continue a base58 run. */
function cutsBase58(range: Range): boolean {
  const { startContainer: start, startOffset, endContainer: end, endOffset } = range;
  const before = start instanceof Text ? start.data[startOffset - 1] : undefined;
  const after = end instanceof Text ? end.data[endOffset] : undefined;
  return BASE58.test(before ?? '') || BASE58.test(after ?? '');
}

/** Inside our UI — the host itself, or (where the browser exposes shadow nodes) a node in its shadow tree. */
function isOurs(node: Node, host: Node | null): boolean {
  if (!host) return false;
  const root = node.getRootNode();
  return node === host || host.contains(node) || (root instanceof ShadowRoot && root.host === host);
}

/**
 * The page selection Lune should react to — one that holds Solana addresses — or null. Ignores selections inside
 * `host` (our own UI) and form fields.
 */
export function readPageSelection(host: Node | null): PageSelection | null {
  const selection = document.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0).cloneRange();
  const node = range.commonAncestorContainer;
  const element = node instanceof Element ? node : node.parentElement;
  if (!element || isOurs(node, host) || element.closest('input, textarea, select')) return null;
  const text = selection.toString().trim();
  // An address split across elements (highlighted edges, <wbr>) is still one when it is all that is selected — and only
  // when the selection does not cut into a longer base58 run (a partly selected address can decode as another one).
  const whole = cutsBase58(range) ? null : parseSolanaAddress(text);
  const addresses = addressesIn(range);
  if (!addresses.length && whole) addresses.push({ address: whole, range });
  return addresses.length ? { text, range, addresses } : null;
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
 * press outside `host`. `dismiss()` hides the current selection until it changes (Escape).
 *
 * Only a selection the user made counts (one read after their own pointerup/keyup, or handed back with `refresh()`):
 * a page script selecting addresses itself must not get chips (each one looks its address up in the owner's contacts).
 * A page can still set the selection inside the user's own click, so the chips give nothing away either: one size,
 * saved or not (SelectionChip).
 */
export function useSelectionAnchor(host: Node | null) {
  const [selection, setSelection] = useState<PageSelection | null>(null);
  const dismissed = useRef<string | null>(null);
  /** The selection as of the user's last own action; `selectionchange` alone can only take it away. */
  const userMade = useRef<PageSelection | null>(null);
  const update = useRef<(byUser: boolean) => void>(() => {});

  const dismiss = useCallback(() => {
    dismissed.current = readPageSelection(host)?.text ?? null;
    setSelection(null);
  }, [host]);

  /** Re-reads the selection as the user's (after Lune itself puts their selection back). */
  const refresh = useCallback(() => update.current(true), []);

  useEffect(() => {
    let timer = 0;
    let pressed = false;
    let byUser = false;

    update.current = (fromUser) => {
      const next = readPageSelection(host);
      if (fromUser) userMade.current = next;
      else if (!sameSelection(next, userMade.current)) userMade.current = null;
      const current = userMade.current;
      if (current?.text !== dismissed.current) dismissed.current = null;
      const visible = current && current.text !== dismissed.current ? current : null;
      setSelection((prev) => (sameSelection(prev, visible) ? prev : visible));
    };
    const schedule = (delay: number, fromUser = false) => {
      clearTimeout(timer);
      // A selectionchange landing right after the user's pointerup must not downgrade that read.
      byUser ||= fromUser;
      timer = window.setTimeout(() => {
        const fromUserNow = byUser;
        byUser = false;
        update.current(fromUserNow);
      }, delay);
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
      schedule(0, event.isTrusted);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (!isInside(event)) schedule(60, event.isTrusted);
    };
    const onSelectionChange = () => {
      if (!pressed) schedule(SETTLE_MS);
    };

    // Mounted by the user's own selection (the content script mounts on a trusted pointerup/keyup).
    schedule(0, true);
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

  return { selection, dismiss, refresh };
}
